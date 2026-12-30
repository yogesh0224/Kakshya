"""Phase 3: advisory scans of the exact local Phase 1 candidate images.
Network access is used for public package/advisory services only. No application
server, database, credentials, host mounts, auto-fix, or deployment is used.
"""
import json
import os
from pathlib import Path
import subprocess
import sys
import uuid
from datetime import datetime, timezone


def require(condition, message):
    if not condition:
        raise RuntimeError(message)


def output(args):
    return subprocess.check_output(args, text=True, encoding='utf-8').strip()


def parse_audit(kind, raw, status, diagnostic=""):
    # Backend parity tool emits JSON on stdout and its final marker on stderr.
    if kind == 'python':
        data = json.loads(raw)
        lines = [line.strip() for line in diagnostic.splitlines() if line.strip()]
        marker = lines[-1] if lines else ""
        require(isinstance(data, dict) and isinstance(data.get('dependencies'), list), 'Invalid Python audit report')
        packages = data['dependencies']
        require(bool(packages), 'Empty Python audit inventory')
        require(all(isinstance(p, dict) and isinstance(p.get('vulns'), list) for p in packages), 'Incomplete Python audit inventory')
        findings = sum(len(p['vulns']) for p in packages)
        passed = status == 0 and findings == 0 and marker == 'AUDIT_COMPLETED_NO_KNOWN_FINDINGS'
        return data, {'passed': passed, 'packages': len(packages), 'findings': findings, 'exit_code': status}
    data = json.loads(raw)
    require(isinstance(data, dict) and not data.get('error'), 'npm audit was unavailable')
    counts = data.get('metadata', {}).get('vulnerabilities')
    require(isinstance(counts, dict) and all(type(counts.get(k)) is int and counts[k] >= 0 for k in ('info','low','moderate','high','critical','total')), 'Incomplete npm audit report')
    total = counts['total']
    require(total == sum(counts[k] for k in ('info','low','moderate','high','critical')), 'Inconsistent npm audit counts')
    return data, {'passed': status == 0 and total == 0, 'findings': total, 'severity_counts': counts, 'exit_code': status}


def main():
    require(os.name == 'nt' and not os.getenv('DOCKER_HOST') and not os.getenv('DOCKER_CONTEXT'), 'Run on local Windows Docker Desktop without Docker host/context overrides')
    docker = ['docker', '--context', 'desktop-linux']
    endpoint = output(docker + ['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}'])
    require(endpoint.lower().startswith('npipe:') and 'dockerdesktoplinuxengine' in endpoint.lower(), 'Expected local Docker Desktop Linux engine')
    require(output(docker + ['info','--format','{{.OSType}}']) == 'linux', 'Expected Linux containers')
    require(not output(['git','status','--porcelain']), 'Working tree must be clean')
    sha = output(['git','rev-parse','HEAD'])
    images = {'python':'kakshya-backend-candidate:'+sha[:12], 'npm':'kakshya-source-candidate:'+sha[:12]}
    image_ids = {}
    for kind, image in images.items():
        info = json.loads(output(docker + ['image','inspect',image]))[0]
        require(info['Config'].get('Labels',{}).get('org.opencontainers.image.revision') == sha, 'Candidate image revision does not match HEAD; rerun Phase 1')
        image_ids[kind] = info['Id']
    print('Candidate:', sha, flush=True)
    print('Public advisory queries disclose package names and versions, not student data or production credentials.')
    if input('Type AUDIT to start: ') != 'AUDIT':
        print('Cancelled; no scans started.'); return 0
    report_dir = Path(os.environ['LOCALAPPDATA']) / 'KakshyaCI' / 'reports' / (sha[:12] + '-' + uuid.uuid4().hex[:8])
    report_dir.mkdir(parents=True, exist_ok=False)
    commands = {
        'python': ['--entrypoint','python',image_ids['python'],'/app/dependency_inventory.py','--audit','json'],
        'npm': ['--workdir','/candidate','--entrypoint','npm',image_ids['npm'],'audit','--json','--audit-level=low','--ignore-scripts','--registry=https://registry.npmjs.org/'],
    }
    results = {}
    for kind, command in commands.items():
        name = 'kakshya-ci-audit-' + kind + '-' + uuid.uuid4().hex[:12]
        print('Scanning:',kind,flush=True)
        try:
            p = subprocess.run(docker + ['run','--rm','--name',name,'--pull','never','--network','bridge','--cap-drop','ALL','--security-opt','no-new-privileges',*command],capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=1200)
            # Reports are local, outside the repository; raw error output is retained for troubleshooting.
            (report_dir / (kind+'-stdout.txt')).write_text(p.stdout,encoding='utf-8')
            (report_dir / (kind+'-stderr.txt')).write_text(p.stderr,encoding='utf-8')
            try:
                report, outcome = parse_audit(kind,p.stdout,p.returncode,p.stderr)
                (report_dir / (kind+'-audit.json')).write_text(json.dumps(report,indent=2),encoding='utf-8')
            except (ValueError,RuntimeError,TypeError) as exc:
                outcome = {'passed':False,'exit_code':p.returncode,'reason':'Incomplete or unavailable audit; inspect saved local report'}
            results[kind] = outcome
            print(kind+': '+json.dumps(outcome),flush=True)
        finally:
            subprocess.run(docker+['rm','-f',name],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,timeout=45)
            names = output(docker+['ps','-a','--format','{{.Names}}']).splitlines()
            require(name not in names,'Temporary scan container remains')
    summary = {'candidate':sha,'images':image_ids,'timestamp':datetime.now(timezone.utc).isoformat(),'results':results,'scope':'Python installed packages and npm lockfile advisories only; not OS/native libraries, source-code scanning or release approval'}
    (report_dir/'summary.json').write_text(json.dumps(summary,indent=2),encoding='utf-8')
    print('Reports:',report_dir,flush=True)
    if all(r['passed'] for r in results.values()):
        print('PASS_PACKAGE_ADVISORY_PHASE3 (not release approval)',flush=True); return 0
    print('HOLD: advisory findings or scanner failure; review reports, do not auto-fix.',flush=True); return 1


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (RuntimeError, OSError, subprocess.SubprocessError, KeyboardInterrupt) as exc:
        print('HOLD:',str(exc) if isinstance(exc,RuntimeError) else type(exc).__name__,file=sys.stderr)
        sys.exit(1)
