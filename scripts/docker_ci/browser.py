"""Phase 2: local Docker browser gate reusing the Phase 1 source and backend images.
No production credentials, exposed ports, persistent DB volumes or live Google requests.
"""
import os
import secrets
import subprocess
import sys
import time
import uuid

HEAD = ""
BACKEND = ""
SOURCE = ""
PG_IMAGE = "postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5"
BROWSER = "kakshya-browser-verify:08da8bae49b1"
D = ["docker", "--context", "desktop-linux"]
T = uuid.uuid4().hex[:10]
PG, CACHE, BE, TRANSFER, WEB = ["kakshya-ci-browser-" + x + "-" + T for x in ("pg", "redis", "api", "transfer", "suite")]
WORK = "/tmp/kakshya-ci-candidate"
PASSWORD = secrets.token_urlsafe(24)
ENV = {
    "DJANGO_DEBUG": "0", "DJANGO_SECRET_KEY": secrets.token_urlsafe(48),
    "DJANGO_SECURE_SSL_REDIRECT": "0", "DJANGO_SECURE_COOKIES": "0", "DJANGO_SECURE_HSTS_SECONDS": "0",
    "DJANGO_ALLOWED_HOSTS": "localhost,127.0.0.1",
    "CSRF_TRUSTED_ORIGINS": "http://127.0.0.1:5173,http://localhost:5173",
    "CORS_ALLOWED_ORIGINS": "http://127.0.0.1:5173,http://localhost:5173",
    "KAKSHYA_DATABASE_BACKEND": "postgresql", "POSTGRES_HOST": "127.0.0.1",
    "POSTGRES_PORT": "5432", "POSTGRES_DB": "kakshya_test", "POSTGRES_USER": "kakshya",
    "POSTGRES_PASSWORD": PASSWORD, "KAKSHYA_REDIS_URL": "redis://127.0.0.1:6379/14",
    "KAKSHYA_CLASSROOM_ACCESS_ENABLED": "1", "KAKSHYA_CLASSROOM_LOBBY_ENABLED": "1",
    "KAKSHYA_DISPOSABLE_BROWSER_DB": "1",
    "KAKSHYA_CLASS_PIN_PEPPER": secrets.token_urlsafe(40),
    "KAKSHYA_STORAGE_BACKEND": "local", "KAKSHYA_MEDIA_ROOT": "/tmp/browser-media",
    "DJANGO_EMAIL_BACKEND": "django.core.mail.backends.locmem.EmailBackend",
    "KAKSHYA_AUTH_LOGIN_RATE": "1000/min", "KAKSHYA_AUTH_REGISTRATION_RATE": "1000/hour",
    "KAKSHYA_AUTH_PASSWORD_RESET_RATE": "1000/hour", "KAKSHYA_AUTH_RESET_CONFIRM_RATE": "1000/hour",
    "KAKSHYA_GOOGLE_AUTH_ENABLED": "0", "PYTHONDONTWRITEBYTECODE": "1",
}
SEED = """from authenticate.models import User, TeachingEntitlement
for name, label, staff, teacher in (
    ('ci-teacher', 'CI Teacher', False, True),
    ('ci-learner', 'CI Learner', False, False),
    ('ci-outsider', 'CI Outsider', False, False),
    ('ci-operator', 'CI Operator', True, False),
    ('ci-phase4-operator', 'Phase4 Operator', True, False),
    ('ci-revocable-teacher', 'CI Revocable Teacher', False, True),
):
    u=User.objects.create_user(username=name,email=name+'@example.test',display_name=label,password='Correct-Horse-71!',is_staff=staff)
    if teacher: TeachingEntitlement.objects.create(user=u,enabled=True)
"""
def require(value, message):
    if not value:
        raise RuntimeError(message)
def run(args, stage, *, capture=False, timeout=1800, check=True):
    r = subprocess.run(args, stdout=subprocess.PIPE if capture else None,
                       stderr=subprocess.PIPE if capture else None, timeout=timeout)
    if check and r.returncode:
        raise RuntimeError(stage + f" failed (exit {r.returncode})")
    return r
def output(args, stage):
    return run(args, stage, capture=True).stdout.decode("utf-8").strip()
def docker(*args, stage="Docker", capture=False, timeout=1800, check=True):
    return run(D+list(args),stage,capture=capture,timeout=timeout,check=check)
def envargs(values):
    return [part for k,v in values.items() for part in ("-e",k+"="+v)]
def extract(container, dest, *paths):
    docker("exec",container,"mkdir","-p",dest,stage="Prepare archive directory")
    producer=subprocess.Popen(["git","archive","--format=tar",HEAD,*paths],stdout=subprocess.PIPE)
    try:
        consumer=subprocess.run(D+["exec","-i",container,"tar","-xf","-","-C",dest],
                                stdin=producer.stdout,timeout=300)
        producer.stdout.close()
        require(producer.wait(timeout=30)==0 and consumer.returncode==0,"Archive extraction failed")
    finally:
        if producer.poll() is None:
            producer.kill()
            producer.wait()
def wait_ready(container, command, label):
    for _ in range(75):
        r=docker("exec",container,*command,stage=label,capture=True,check=False,timeout=10)
        if r.returncode==0: return
        time.sleep(2)
    raise RuntimeError(label+" not ready")
def preflight():
    require(os.name=="nt" and not os.getenv("DOCKER_HOST") and not os.getenv("DOCKER_CONTEXT"),
            "Run locally on Windows Docker Desktop, without Docker host/context overrides")
    endpoint=output(D+["context","inspect","desktop-linux","--format","{{.Endpoints.docker.Host}}"],"Docker context")
    require(endpoint.lower().startswith("npipe:") and "dockerdesktoplinuxengine" in endpoint.lower(),
            "Expected local Docker Desktop Linux engine")
    global HEAD, BACKEND, SOURCE
    HEAD = output(["git","rev-parse","HEAD"],"Git SHA")
    require(not output(["git","status","--porcelain"],"Git status"),"Working tree is not clean")
    BACKEND = "kakshya-backend-candidate:" + HEAD[:12]
    SOURCE = "kakshya-source-candidate:" + HEAD[:12]
    print("Candidate:",HEAD,flush=True)
    for image in (BACKEND,SOURCE,BROWSER,PG_IMAGE,"redis:7-alpine"):
        docker("image","inspect",image,stage="Existing image "+image,capture=True)
    for image in (BACKEND,SOURCE):
        require(output(D+["image","inspect",image,"--format",'{{ index .Config.Labels "org.opencontainers.image.revision" }}'],"Image revision")==HEAD,
                "Phase 1 candidate image mismatch; rerun Phase 1 on HEAD")
    version=output(D+["run","--rm","--pull","never","--network","none","--entrypoint","python",BROWSER,"-m","playwright","--version"],"Browser version")
    require(version.strip()=="Version 1.56.0","Expected CI Playwright 1.56.0")
    for image in (SOURCE,BROWSER):
        require(output(D+["run","--rm","--pull","never","--network","none","--entrypoint","node",image,"--version"],"Node version").startswith("v20."),"Expected Node 20 in both images")
    print("PASS_EXACT_PHASE1_IMAGES_AND_BROWSER_RUNTIME",flush=True)
def transfer_source():
    # Reuse the archive and lockfile-installed node_modules from the exact
    # successful source image. Both containers are isolated; no host bind mount.
    docker("exec",WEB,"mkdir","-p",WORK,stage="Prepare browser workdir")
    producer=subprocess.Popen(D+["run","--rm","--name",TRANSFER,"--pull","never","--network","none","--entrypoint","tar",SOURCE,"-C","/candidate","-cf","-","."],stdout=subprocess.PIPE)
    try:
        consumer=subprocess.run(D+["exec","-i",WEB,"tar","-xf","-","-C",WORK],stdin=producer.stdout,timeout=600)
        producer.stdout.close()
        require(producer.wait(timeout=60)==0 and consumer.returncode==0,"Source image transfer failed")
    finally:
        if producer.poll() is None:
            producer.kill()
            producer.wait()
    docker("exec","--workdir",WORK,WEB,"sh","-c","test -f package-lock.json && test -d node_modules && test -f tests/run_browser_suite.py && test -d dist",stage="Check exact transferred source and dependencies")
def main():
    print("Phase 2 reuses local Phase 1 images. No downloads, npm installs or production connections.")
    if input("Type BROWSERTEST to start: ")!="BROWSERTEST":
        print("Cancelled."); return False
    docker("run","-d","--rm","--pull","never","--name",PG,"--network","none",
           "--tmpfs","/var/lib/postgresql:rw,size=512m","--shm-size","128m",
           "-e","POSTGRES_DB=kakshya_test","-e","POSTGRES_USER=kakshya","-e","POSTGRES_PASSWORD="+PASSWORD,
           PG_IMAGE,stage="Isolated postgres",capture=True)
    wait_ready(PG,["pg_isready","-h","127.0.0.1","-U","kakshya","-d","kakshya_test"],"PostgreSQL")
    docker("run","-d","--rm","--pull","never","--name",CACHE,"--network","container:"+PG,
           "--tmpfs","/data:rw,size=64m","redis:7-alpine","redis-server","--save","","--appendonly","no",
           stage="Isolated Redis",capture=True)
    wait_ready(CACHE,["redis-cli","ping"],"Redis")
    docker("run","-d","--rm","--pull","never","--name",BE,"--network","container:"+PG,
           *envargs(ENV),"--entrypoint","sleep",BACKEND,"86400",stage="Backend service",capture=True)
    extract(BE,"/tmp","tests/keop_browser_settings.py")
    docker("exec",BE,"python","/app/manage.py","migrate","--noinput",stage="Fresh database migrations")
    docker("exec",BE,"python","/app/manage.py","shell","-c",SEED,stage="Synthetic role fixtures")
    docker("exec","-d","-e","PYTHONPATH=/tmp/tests",BE,"sh","-c",
           "python /app/manage.py runserver 127.0.0.1:8000 --noreload --settings=keop_browser_settings >/tmp/django-browser.log 2>&1",
           stage="Django server")
    docker("run","-d","--rm","--pull","never","--name",WEB,"--network","container:"+PG,
           "--shm-size","512m","-e","KAKSHYA_BASE_URL=http://127.0.0.1:5173",
           "-e","KAKSHYA_DISPOSABLE_BROWSER_DB=1","-e","PYTHONDONTWRITEBYTECODE=1",
           "--entrypoint","sleep",BROWSER,"86400",stage="Browser suite container",capture=True)
    transfer_source()
    docker("exec","-d","--workdir",WORK,WEB,"sh","-c",
           "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort >/tmp/vite-browser.log 2>&1",stage="Vite CI development server")
    probe="import urllib.request as u; [u.urlopen('http://127.0.0.1:'+p,timeout=5).close() for p in ('8000/api/auth/csrf/','5173/','5173/api/auth/csrf/')]"
    wait_ready(WEB,["python","-c",probe],"Backend, frontend and proxy")
    # This specific CI-only probe imports a source module under /tests.
    # Production Vite preview intentionally does not distribute that module.
    probe_type=output(D+["exec",WEB,"python","-c","import urllib.request as u; print(u.urlopen('http://127.0.0.1:5173/tests/classroom_directory_mount_probe.js').headers.get('Content-Type',''))"],"CI source probe")
    require("javascript" in probe_type.lower(),"CI source probe not served as JavaScript")
    print("PASS_ISOLATED_CI_DEV_SERVERS_AND_SOURCE_PROBE",flush=True)
    docker("exec","--workdir",WORK,WEB,"python","-B","-m","unittest","discover","-s","tests","-p","browser_institutions.py","-v",stage="Institution PDF replay",timeout=600)
    for name in (
        "browser_teaching_vision.TeachingMemoryProjectorAcceptance.test_03_pan_cancellation_and_tool_change_discard_ghost_offsets",
        "browser_student_memory_route.StudentMemoryEnrollmentRouteRegression.test_saved_wide_slide_focus_and_full_writing_preserve_overlay",
        "browser_teaching_vision.TeachingMemoryProjectorAcceptance.test_00_fresh_teacher_memory_deep_link_recovers_stale_directory",
    ):
        docker("exec","--workdir",WORK,"-e","PYTHONPATH=tests",WEB,"python","-B","-m","unittest",name,"-v",stage="Required targeted browser check",timeout=600)
    docker("exec","--workdir",WORK,WEB,"python","-B","tests/run_browser_suite.py",stage="All discovered Chromium/Firefox tests",timeout=3600)
    print("PASS_FULL_BROWSER_SUITE",flush=True)
    return True
def cleanup():
    for name in (WEB,BE,CACHE,PG,TRANSFER):
        docker("rm","-f",name,stage="Cleanup",capture=True,check=False,timeout=45)
    names=output(D+["ps","-a","--format","{{.Names}}"],"Container cleanup verification").splitlines()
    require(not set(names)&{WEB,BE,CACHE,PG,TRANSFER},"A temporary container remains")
    print("CLEANUP_VERIFIED; NO PRODUCTION CHANGES",flush=True)
if __name__=="__main__":
    try:
        preflight()
        try:
            success=main()
        except (RuntimeError,subprocess.SubprocessError,OSError,KeyboardInterrupt):
            # Only synthetic local test data is present. Capture limited startup diagnostics.
            for name,log in ((BE,"/tmp/django-browser.log"),(WEB,"/tmp/vite-browser.log")):
                r=docker("exec",name,"tail","-n","35",log,stage="Local synthetic diagnostics",capture=True,check=False,timeout=10)
                if r.returncode==0: print(r.stdout.decode("utf-8",errors="replace"),flush=True)
            raise
        finally:
            cleanup()
        if success: print("PASS_BROWSER_PHASE2 (not release approval)")
    except (RuntimeError,subprocess.SubprocessError,OSError,KeyboardInterrupt) as e:
        print("HOLD:",str(e) if isinstance(e,RuntimeError) else type(e).__name__,file=sys.stderr)
        sys.exit(1)
