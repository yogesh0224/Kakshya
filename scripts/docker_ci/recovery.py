"""Synthetic PostgreSQL/Redis and private-media CI gate. No production access."""
import os
import secrets
import subprocess
import sys
import time
import uuid
from browser import D, PG_IMAGE, require, output, docker, envargs, wait_ready

SUFFIX = uuid.uuid4().hex[:12]
PG, REDIS, API = ('kakshya-ci-recovery-'+x+'-'+SUFFIX for x in ('pg','redis','api'))
PASSWORD = secrets.token_urlsafe(24)
RESTORE = 'kakshya_restore_1_1'
ROOT = '/tmp/ci-recovery-source'
MEDIA = '/tmp/ci-recovery-media'
ENV = {'DJANGO_DEBUG':'0','DJANGO_SECRET_KEY':secrets.token_urlsafe(64),
       'DJANGO_SECURE_SSL_REDIRECT':'0','DJANGO_SECURE_COOKIES':'0','DJANGO_SECURE_HSTS_SECONDS':'0',
       'DJANGO_ALLOWED_HOSTS':'localhost,127.0.0.1','KAKSHYA_DATABASE_BACKEND':'postgresql',
       'POSTGRES_HOST':'127.0.0.1','POSTGRES_PORT':'5432','POSTGRES_DB':'kakshya_test',
       'POSTGRES_USER':'kakshya','POSTGRES_PASSWORD':PASSWORD,'KAKSHYA_REDIS_URL':'',
       'KAKSHYA_EDGE_SECRET':'','KAKSHYA_STORAGE_BACKEND':'local','KAKSHYA_MEDIA_ROOT':MEDIA+'/source',
       'DJANGO_EMAIL_BACKEND':'django.core.mail.backends.locmem.EmailBackend','KAKSHYA_RECOVERY_REHEARSAL':'1',
       'KAKSHYA_GOOGLE_AUTH_ENABLED':'0','PYTHONPATH':'/app','PYTHONDONTWRITEBYTECODE':'1',
       'KAKSHYA_AUTH_LOGIN_RATE':'1000/min','KAKSHYA_AUTH_REGISTRATION_RATE':'1000/hour',
       'KAKSHYA_AUTH_PASSWORD_RESET_RATE':'1000/hour','KAKSHYA_AUTH_RESET_CONFIRM_RATE':'1000/hour'}


def execute(*args, env=None, stage='Recovery check'):
    docker('exec','--workdir',ROOT,*envargs(env or {}),API,*args,stage=stage)


def pg(*args):
    docker('exec','-e','PGPASSWORD='+PASSWORD,'-e','PGHOST=127.0.0.1','-e','PGUSER=kakshya',PG,*args,stage='Isolated PostgreSQL archive operation')


def main():
    require(os.name=='nt' and not os.getenv('DOCKER_HOST') and not os.getenv('DOCKER_CONTEXT'),'Use local Windows Docker Desktop without host/context overrides')
    endpoint=output(D+['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}'],'Docker context')
    require(endpoint.lower().startswith('npipe:') and 'dockerdesktoplinuxengine' in endpoint.lower(),'Expected local Docker Desktop Linux engine')
    require(not output(['git','status','--porcelain'],'Git status'),'Working tree must be clean')
    head=output(['git','rev-parse','HEAD'],'Candidate')
    image='kakshya-backend-candidate:'+head[:12]
    require(output(D+['image','inspect',image,'--format','{{ index .Config.Labels "org.opencontainers.image.revision" }}'],'Image revision')==head,'Expected exact Phase 1 image')
    for tag in (PG_IMAGE,'redis:7-alpine'):
        docker('image','inspect',tag,stage='Existing image',capture=True)
    print('Recovery candidate:',head,flush=True)
    try:
        docker('run','-d','--rm','--pull','never','--name',PG,'--network','none','--tmpfs','/var/lib/postgresql:rw,size=512m','--shm-size','128m','-e','POSTGRES_DB=kakshya_test','-e','POSTGRES_USER=kakshya','-e','POSTGRES_PASSWORD='+PASSWORD,PG_IMAGE,stage='Disposable PostgreSQL',capture=True)
        wait_ready(PG,['pg_isready','-h','127.0.0.1','-U','kakshya','-d','kakshya_test'],'PostgreSQL')
        docker('run','-d','--rm','--pull','never','--name',REDIS,'--network','container:'+PG,'--tmpfs','/data:rw,size=64m','redis:7-alpine','redis-server','--save','','--appendonly','no',stage='Disposable Redis',capture=True)
        wait_ready(REDIS,['redis-cli','ping'],'Redis')
        docker('run','-d','--rm','--pull','never','--name',API,'--network','container:'+PG,*envargs(ENV),'--entrypoint','sleep',image,'86400',stage='Disposable application',capture=True)
        docker('exec',API,'mkdir','-p',ROOT,MEDIA+'/source',MEDIA+'/restored',stage='Private synthetic paths')
        producer=subprocess.Popen(['git','archive','--format=tar',head,'scripts','tests/recovery_rehearsal_fixture.py','tests/redis_throttle_smoke.py'],stdout=subprocess.PIPE)
        try:
            consumer=subprocess.run(D+['exec','-i',API,'tar','-xf','-','-C',ROOT],stdin=producer.stdout,timeout=180)
            producer.stdout.close()
            require(producer.wait(timeout=30)==0 and consumer.returncode==0,'Candidate helper archive failed')
        finally:
            if producer.poll() is None: producer.kill(); producer.wait()
        execute('python','/app/manage.py','check','--deploy','--fail-level','WARNING',env={'DJANGO_SECURE_SSL_REDIRECT':'1','DJANGO_SECURE_COOKIES':'1','DJANGO_SECURE_HSTS_SECONDS':'31536000','DJANGO_SECURE_HSTS_INCLUDE_SUBDOMAINS':'1','DJANGO_SECURE_HSTS_PRELOAD':'1','DJANGO_ALLOWED_HOSTS':'api.example.test','CSRF_TRUSTED_ORIGINS':'https://app.example.test','CORS_ALLOWED_ORIGINS':'https://app.example.test','FRONTEND_ORIGIN':'https://app.example.test'},stage='Synthetic production settings')
        execute('python','/app/manage.py','migrate','--noinput',stage='Fresh synthetic schema')
        execute('python','tests/redis_throttle_smoke.py',env={'KAKSHYA_REDIS_URL':'redis://127.0.0.1:6379/15','KAKSHYA_CLASS_LOOKUP_RATE':'2/min'},stage='Existing Redis worker regression')
        execute('python','tests/recovery_rehearsal_fixture.py','seed',stage='Existing synthetic recovery fixture')
        execute('python','-B','-m','scripts.keop_media_cutover','--source',MEDIA+'/source','--destination',MEDIA+'/cutover','--copy','--confirm-quiesced',stage='Private media cutover')
        execute('python','-B','-m','scripts.keop_media_references','--media-root',MEDIA+'/cutover','--confirm-local-quiesced',env={'DJANGO_DEBUG':'1'},stage='Cutover reference verification')
        pg('pg_dump','--format=custom','--no-owner','--no-acl','--dbname=kakshya_test','--file=/tmp/kakshya-ci.dump')
        pg('pg_restore','--list','/tmp/kakshya-ci.dump')
        execute('sh','-c','tar -czf /tmp/ci-private-media.tar.gz -C '+MEDIA+'/source . && tar -xzf /tmp/ci-private-media.tar.gz -C '+MEDIA+'/restored',stage='Synthetic media archive restore')
        pg('createdb',RESTORE)
        pg('pg_restore','--exit-on-error','--no-owner','--no-acl','--dbname='+RESTORE,'/tmp/kakshya-ci.dump')
        execute('python','tests/recovery_rehearsal_fixture.py','verify',env={'POSTGRES_DB':RESTORE,'KAKSHYA_MEDIA_ROOT':MEDIA+'/restored'},stage='Restored permissions and exact resource bytes')
        execute('python','-B','-m','scripts.keop_media_references','--media-root',MEDIA+'/restored','--confirm-local-quiesced',env={'DJANGO_DEBUG':'1','POSTGRES_DB':RESTORE},stage='Restored reference integrity')
        execute('python','/app/manage.py','migrate','--noinput',env={'KAKSHYA_DATABASE_BACKEND':'sqlite','KAKSHYA_SQLITE_NAME':'/tmp/ci-sqlite.sqlite3'},stage='SQLite migration smoke')
        execute('python','/app/manage.py','check',env={'KAKSHYA_DATABASE_BACKEND':'sqlite','KAKSHYA_SQLITE_NAME':'/tmp/ci-sqlite.sqlite3'},stage='SQLite system check')
    finally:
        for name in (API,REDIS,PG):
            docker('rm','-f',name,stage='Cleanup',capture=True,check=False,timeout=45)
        names=output(D+['ps','-a','--format','{{.Names}}'],'Cleanup verification').splitlines()
        require(not set(names)&{PG,REDIS,API},'Temporary test container remains')
    print('PASS_REDIS_AND_SYNTHETIC_RECOVERY (not production restore approval)',flush=True)


if __name__=='__main__':
    try: main()
    except (RuntimeError,subprocess.SubprocessError,OSError,KeyboardInterrupt) as exc:
        print('HOLD:',str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__,file=sys.stderr);sys.exit(1)
