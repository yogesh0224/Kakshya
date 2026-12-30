"""Run every local Docker CI gate, or finish the untested gates without repeating earlier work."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

FILES = ('source_backend.py','browser.py','dependency.py','recovery.py','run.py','README.md')


def run(root, file, *args, confirmation=None):
    print('\n=== '+file+' ===',flush=True)
    return subprocess.run([sys.executable,'-B',str(root/file),*args],input=confirmation,text=True).returncode


def validate_saved_audits(root, report_dir):
    # Only the already-tested integration candidate is eligible. No new audit
    # or restore is implied by this path; the prior recovery transcript passed.
    report = Path(report_dir).resolve(strict=True)
    expected = 'ab0e9044fe618e00f3ff582b7c339e3c0351d381'
    head = subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
    if head != expected:
        raise SystemExit('HOLD: Candidate differs from the earlier tested commit')
    summary = json.loads((report/'summary.json').read_text(encoding='utf-8'))
    if summary.get('candidate') != head:
        raise SystemExit('HOLD: Saved report candidate does not match HEAD')
    if os.name != 'nt' or os.getenv('DOCKER_HOST') or os.getenv('DOCKER_CONTEXT'):
        raise SystemExit('HOLD: Use local Windows Docker Desktop')
    d = ['docker','--context','desktop-linux']
    endpoint = subprocess.check_output(d+['context','inspect','desktop-linux','--format','{{.Endpoints.docker.Host}}'],text=True).strip().lower()
    if not endpoint.startswith('npipe:') or 'dockerdesktoplinuxengine' not in endpoint:
        raise SystemExit('HOLD: Local Docker engine required')
    import importlib.util
    spec = importlib.util.spec_from_file_location('dependency_report_parser',root/'dependency.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    for kind,prefix in (('python','kakshya-backend-candidate:'),('npm','kakshya-source-candidate:')):
        info = json.loads(subprocess.check_output(d+['image','inspect',prefix+head[:12]],text=True))[0]
        if (info['Id'] != summary['images'][kind] or
            info['Config'].get('Labels',{}).get('org.opencontainers.image.revision') != head):
            raise SystemExit('HOLD: Saved scan image does not match current verified candidate')
        status = summary['results'][kind]['exit_code']
        raw = (report/(kind+'-stdout.txt')).read_text(encoding='utf-8')
        diagnostic = (report/(kind+'-stderr.txt')).read_text(encoding='utf-8')
        _, result = module.parse_audit(kind,raw,status,diagnostic)
        print(kind+': '+json.dumps(result),flush=True)
        if not result['passed']:
            raise SystemExit('HOLD: Saved audit did not pass; review report')
    print('PASS_SAVED_AUDITS_REVALIDATED',flush=True)


def launch(root):
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--remaining',action='store_true',help='Only advisory, Redis and synthetic paired recovery checks (earlier evidence is not revalidated)')
    parser.add_argument('--finalize',help='Revalidate the original saved audit reports; use with --install after previously successful recovery')
    parser.add_argument('--install',action='store_true',help='After all requested checks pass, copy runners into scripts/docker_ci (no commit or push)')
    args=parser.parse_args()
    repo=Path(subprocess.check_output(['git','rev-parse','--show-toplevel'],text=True).strip()).resolve()
    if subprocess.check_output(['git','status','--porcelain'],text=True).strip():
        raise SystemExit('HOLD: Working tree must be clean')
    dest=repo/'scripts'/'docker_ci'
    if args.install and dest.exists():
        raise SystemExit('HOLD: scripts/docker_ci already exists; no overwrite')
    if args.finalize and (args.remaining or not args.install):
        raise SystemExit('HOLD: --finalize requires --install and cannot be combined with --remaining')
    if args.finalize:
        validate_saved_audits(root,args.finalize)
    elif not args.remaining:
        if run(root,'source_backend.py','--full'):
            raise SystemExit('HOLD: source/backend gate failed')
        if run(root,'browser.py',confirmation='BROWSERTEST\n'):
            raise SystemExit('HOLD: browser gate failed')
    # Run both independent remaining gates even when the audit reports findings.
    if not args.finalize:
        scan=run(root,'dependency.py',confirmation='AUDIT\n')
        recovery=run(root,'recovery.py')
        if scan or recovery:
            raise SystemExit('HOLD: dependency or recovery gate failed; review individual reports')
    if args.install:
        dest.mkdir(parents=True,exist_ok=False)
        for name in FILES:
            shutil.copyfile(root/name,dest/name)
        print('INSTALLED: scripts/docker_ci (review and commit separately)',flush=True)
    print('PASS_LOCAL_RUNNERS_INSTALLED_FROM_PRIOR_EVIDENCE' if args.finalize else 'PASS_REMAINING_DOCKER_GATES' if args.remaining else 'PASS_FULL_LOCAL_DOCKER_CI',flush=True)
    print('No production deployment performed. Existing GitHub required checks remain in force.',flush=True)


if __name__=='__main__':
    source=Path(sys.argv[0]).resolve()
    if source.is_file() and zipfile.is_zipfile(source):
        with tempfile.TemporaryDirectory(prefix='kakshya-ci-runner-') as directory:
            root=Path(directory)
            with zipfile.ZipFile(source) as bundle:
                for name in FILES:
                    (root/name).write_bytes(bundle.read(name))
            launch(root)
    else:
        launch(Path(__file__).resolve().parent)
