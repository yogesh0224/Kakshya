"""Phase 1 local Docker CI gate for the committed Kakshya source.

Run from a clean checkout. Default: focused Google regression pilot.
--full: source/frontend gate, backend packaging, migrations and full Django tests.
No deployments, production access, published ports, or Docker-wide cleanup.
"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import tempfile
import uuid

PG_IMAGE = 'postgres:18-alpine@sha256:8b91ad9fee480dd9c050dd82285299bd6922db2a7cf19afb00fdb936ec561ce5'
REDIS_IMAGE = 'redis:7-alpine'
FOCUSED = ['authenticate.test_google_identity', 'authenticate.test_google_oauth', 'authenticate.test_google_connections']
FULL = ['authenticate', 'classrooms', 'teaching', 'operations', 'classroom_access']


def run(args, **kwargs):
    print('> ' + ' '.join(str(a) for a in args), flush=True)
    return subprocess.run(args, check=True, **kwargs)


def output(args):
    return subprocess.check_output(args, text=True, encoding='utf-8').strip()


def compose_model(image):
    db = {'POSTGRES_DB': 'kakshya_test', 'POSTGRES_USER': 'kakshya',
          'POSTGRES_PASSWORD': 'isolated-ci-only-not-production'}
    env = {**db, 'DJANGO_DEBUG': '0', 'DJANGO_SECRET_KEY': 'isolated-ci-only-not-production-20261230',
           'DJANGO_SECURE_SSL_REDIRECT': '0', 'DJANGO_SECURE_COOKIES': '0',
           'DJANGO_SECURE_HSTS_SECONDS': '0', 'DJANGO_ALLOWED_HOSTS': 'localhost,127.0.0.1',
           'KAKSHYA_DATABASE_BACKEND': 'postgresql', 'POSTGRES_HOST': '127.0.0.1', 'POSTGRES_PORT': '5432',
           'KAKSHYA_REDIS_URL': '', 'KAKSHYA_STORAGE_BACKEND': 'local',
           'KAKSHYA_MEDIA_ROOT': '/tmp/test-media', 'DJANGO_EMAIL_BACKEND': 'django.core.mail.backends.locmem.EmailBackend',
           'KAKSHYA_AUTH_LOGIN_RATE': '1000/min', 'KAKSHYA_AUTH_REGISTRATION_RATE': '1000/hour',
           'KAKSHYA_AUTH_PASSWORD_RESET_RATE': '1000/hour', 'KAKSHYA_AUTH_RESET_CONFIRM_RATE': '1000/hour',
           'KAKSHYA_GOOGLE_AUTH_ENABLED': '0', 'PYTHONDONTWRITEBYTECODE': '1'}
    def health(test, retries):
        return {'test': ['CMD', *test], 'interval': '3s', 'timeout': '5s', 'retries': retries}
    return {'services': {
        'postgres': {'image': PG_IMAGE, 'network_mode': 'none', 'environment': db,
                     'tmpfs': ['/var/lib/postgresql:rw,size=512m'], 'shm_size': '128m',
                     'healthcheck': health(['pg_isready','-h','127.0.0.1','-U','kakshya','-d','kakshya_test'],40)},
        'redis': {'image': REDIS_IMAGE, 'network_mode': 'service:postgres',
                  'depends_on': {'postgres': {'condition': 'service_healthy'}},
                  'command': ['redis-server','--save','','--appendonly','no'], 'tmpfs': ['/data:rw,size=64m'],
                  'healthcheck': health(['redis-cli','-h','127.0.0.1','ping'],20)},
        'backend-tests': {'image': image, 'pull_policy': 'never', 'network_mode': 'service:postgres',
                          'depends_on': {'postgres': {'condition': 'service_healthy'}, 'redis': {'condition': 'service_healthy'}},
                          'working_dir': '/tmp', 'environment': env, 'tmpfs': ['/tmp:rw,size=256m,mode=1777'],
                          'entrypoint': ['python','/app/manage.py'], 'command': ['check']}
    }}


def build(archive, sha, name, dockerfile):
    with archive.open('rb') as data:
        run(['docker','build','-f',dockerfile,'--build-arg',f'CANDIDATE_SHA={sha}','-t',name,'-'], stdin=data)
    actual = output(['docker','image','inspect','--format','{{index .Config.Labels "org.opencontainers.image.revision"}}',name])
    if actual != sha:
        raise RuntimeError('Image revision does not match the committed candidate')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--full', action='store_true', help='Run the source/frontend build and full backend suite rather than focused Google tests')
    args = parser.parse_args()
    root = Path(output(['git','rev-parse','--show-toplevel']))
    os.chdir(root)
    if output(['git','status','--porcelain']):
        raise RuntimeError('Working tree must be clean. Review git status before running this gate.')
    sha = output(['git','rev-parse','HEAD'])
    if os.environ.get('DOCKER_HOST') or os.environ.get('DOCKER_CONTEXT'):
        raise RuntimeError('Unset explicit DOCKER_HOST/DOCKER_CONTEXT overrides; use a local Docker context.')
    context = output(['docker','context','show'])
    endpoint = output(['docker','context','inspect',context,'--format','{{.Endpoints.docker.Host}}'])
    if not (endpoint.startswith('unix:///') or endpoint.startswith('npipe:////./pipe/')):
        raise RuntimeError('This test runner requires a local Docker endpoint.')
    if output(['docker','info','--format','{{.OSType}}']) != 'linux':
        raise RuntimeError('Switch Docker Desktop to Linux containers.')
    run(['docker','compose','version'])
    print(f'CANDIDATE: {sha}; mode: {"full" if args.full else "focused"}', flush=True)
    image = 'kakshya-backend-candidate:' + sha[:12]
    with tempfile.TemporaryDirectory(prefix='kakshya-ci-') as directory:
        work = Path(directory)
        archive = work / 'candidate.tar'
        with archive.open('wb') as target:
            run(['git','archive','--format=tar',sha], stdout=target)
        if args.full:
            build(archive, sha, 'kakshya-source-candidate:' + sha[:12], 'docker/verify.Dockerfile')
        build(archive, sha, image, 'docker/backend.Dockerfile')
        compose = work / 'compose.json'
        compose.write_text(json.dumps(compose_model(image),indent=2),encoding='utf-8')
        env_file = work / 'empty.env'
        env_file.touch()
        project = 'kakshya-ci-' + uuid.uuid4().hex[:12]
        cmd = ['docker','compose','--project-directory',str(work),'--env-file',str(env_file),'-f',str(compose),'-p',project]
        run(cmd + ['config','--quiet'])
        # Never run down on an existing project. Random project names avoid collisions.
        completed = False
        try:
            run(cmd + ['up','-d','--wait','--wait-timeout','180','postgres','redis'])
            def manage(*arguments):
                run(cmd + ['run','--rm','--no-deps','-T','backend-tests',*arguments])
            manage('check')
            manage('makemigrations','--check','--dry-run')
            manage('migrate','--noinput')
            manage('test',*(FULL if args.full else FOCUSED),'--noinput','--parallel','1')
            completed = True
        finally:
            print('Cleaning up disposable project only: ' + project, flush=True)
            run(cmd + ['down','--timeout','10'])
        if completed:
            print('PASS: ' + ('SOURCE_FRONTEND_AND_BACKEND_PHASE1' if args.full else 'FOCUSED_GOOGLE_PHASE1'), flush=True)
            print('NOT RELEASE APPROVAL: browser, Redis throttle, recovery and deployment gates are separate.', flush=True)


if __name__ == '__main__':
    try:
        main()
    except (RuntimeError, subprocess.CalledProcessError, OSError) as exc:
        raise SystemExit(f'HOLD: {exc}') from None
