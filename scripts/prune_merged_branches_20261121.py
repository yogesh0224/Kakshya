#!/usr/bin/env python3
"""Safely retire the 25 branches proven to be ancestors of Kakshya main on 2026-11-21.

Run from the repository checkout on Windows Command Prompt or any terminal:
    python scripts/prune_merged_branches_20261121.py             # audit only
    python scripts/prune_merged_branches_20261121.py --execute   # archive, then prune

The fixed SHA allowlist prevents removal of a branch that gains new commits.
Each deleted branch is first preserved as a verified remote lightweight tag.
This script intentionally does not touch divergent branches or open PR heads.
"""
import argparse
import re
import subprocess
import sys

REPO = "yogesh0224/Kakshya"
ARCHIVE_PREFIX = "archive/kakshya-merged-2026-11-21"
EXPECTED = {
    "audit/product-wide-screen-declutter-20261120": "6a47f9d8897605c5e6054e64f4e50f37da072457",
    "audit/ui-clutter-prune-20261120": "7b323f164bc798f9c4e248873bd07035137c348c",
    "feat/class-memory-teacher-pages-20261118": "6edd6ae18a31ba97c0e3179289525ce66bc5cf1c",
    "feat/institution-onboarding-approval-20261118": "7b323f164bc798f9c4e248873bd07035137c348c",
    "fix/coordinator-invite-verified-email-20261120": "dfa211ca53585f45dff955dc9c30630d912be1ce",
    "fix/coordinator-jsx-and-regressions-20261120": "c145f52ec2aee94deff1e8474c76630809ba13fa",
    "fix/frontend-security-assertions-20261121": "67908397a7f1e2499c226b241e539908028fadb8",
    "fix/institution-coordinator-consent-20261120": "af91f5a22b145fff5579e743531821500d652e96",
    "fix/institution-invitation-authorization-20261120": "a1cb32fbf20687d25cf1d9aaf462d7717df19f50",
    "fix/institution-teacher-seat-serialization-20261121": "0fa272cc5c0d6962abf7aedac9dfc535d08e89a9",
    "fix/postgres-race-gate-reliability-20261121": "d64c5f86b07414f02288346c522f42099f6f9af6",
    "fix/staff-directory-build-and-payload-20261120": "467db0e4b3ffd7f98fc306ea31e3649d686b212c",
    "fix/staff-teacher-classroom-revocation-20261121": "9eff7646dee27aa6ded5081aaf82044635e61871",
    "fix/ui-regressions-and-secondary-workflows-20261121": "fe29e88f007b11ce8b2d092b05d20d22d9ef1826",
    "integration/coordinator-staff-check-20261120": "37359e9d2df6c3cf20913ac43b3d115d59492603",
    "integration/onboarding-coordinator-staff-qa-20261120": "5528f290d9e511e49c69fa9e0572707a81c896c2",
    "integration/staff-list-state-merge-gate-20261120": "444bdc6ad26615b3a704b197f692362430f496cc",
    "security/legacy-resource-link-output-20261121": "2a9a1727b45f86f1d248e12bb186657b6f932224",
    "security/library-authorization-attack-tests-20261121": "01ee6a63d9b1274cf5d47da0ae5c82a04a564e07",
    "security/library-teacher-pin-boundaries-20261121": "4bef87078704c53048bd4b56f816d9ab960eb897",
    "security/pin-revocation-race-authorization-20261121": "99e4716835b889b84f96b1fa752ef34e6d8a970f",
    "test/institution-coordinator-invite-regressions-20261121": "5f4327e5d6a5d33386a26608b0f3e4463bb128f8",
    "test/postgres-pin-concurrency-20261121": "2072459d990b4b8bdbefa6083760ff3e2b4b59eb",
    "ux/coordinator-today-action-first-20261120": "1e2a81427c851c97d7b30b07197b4531590fccac",
    "ux/library-teacher-workspace-clarity-20261121": "d79d4f25f23daf7088669cb57840fd51150765ae",
}


def git(*args, check=True):
    result = subprocess.run(["git", *args], capture_output=True, text=True, check=False)
    if check and result.returncode:
        raise RuntimeError("git " + " ".join(args) + ": " + (result.stderr.strip() or str(result.returncode)))
    return result


def remote_refs(kind):
    result = git("ls-remote", "--refs", "--" + kind, "origin")
    found = {}
    for line in result.stdout.splitlines():
        fields = line.split()
        if len(fields) != 2 or not re.fullmatch(r"[0-9a-f]{40}", fields[0]):
            raise RuntimeError("Unexpected ls-remote line: " + line)
        if fields[1] in found:
            raise RuntimeError("Duplicate remote ref: " + fields[1])
        found[fields[1]] = fields[0]
    return found


def is_ancestor(commit, head):
    code = git("merge-base", "--is-ancestor", commit, head, check=False).returncode
    if code not in (0, 1):
        raise RuntimeError("Cannot compare " + commit + " with " + head)
    return code == 0


def main(execute):
    origin = git("remote", "get-url", "origin").stdout.strip()
    if not re.search(r"github\.com[/:]yogesh0224/Kakshya(?:\.git)?$", origin, re.IGNORECASE):
        raise RuntimeError("Refusing unexpected origin: " + origin)
    if git("branch", "--show-current").stdout.strip() != "main":
        raise RuntimeError("Check out main first: git switch main")
    if len(EXPECTED) != 25 or any(b in ("main", "master") for b in EXPECTED):
        raise RuntimeError("Invalid retirement allowlist")
    git("fetch", "--prune", "origin")
    local_head = git("rev-parse", "HEAD").stdout.strip()
    heads = remote_refs("heads")
    main_head = heads.get("refs/heads/main")
    if not main_head or local_head != main_head:
        raise RuntimeError("Pull main first: git pull --ff-only origin main")
    tags = remote_refs("tags")

    present = []
    already_retired = []
    for branch, expected_sha in EXPECTED.items():
        branch_ref = "refs/heads/" + branch
        tag_ref = "refs/tags/" + ARCHIVE_PREFIX + "/" + branch
        actual_sha = heads.get(branch_ref)
        archive_sha = tags.get(tag_ref)
        if archive_sha is not None and archive_sha != expected_sha:
            raise RuntimeError("Conflicting archive tag for " + branch)
        if actual_sha is None:
            if archive_sha != expected_sha:
                raise RuntimeError("Branch missing without verified archive: " + branch)
            already_retired.append(branch)
            continue
        if actual_sha != expected_sha:
            raise RuntimeError("Branch moved; do not delete without re-audit: " + branch)
        git("cat-file", "-e", expected_sha + "^{commit}")
        if not is_ancestor(expected_sha, main_head):
            raise RuntimeError("Branch tip not in main: " + branch)
        present.append(branch)

    print("Repository:", REPO)
    print("Verified main:", main_head)
    print("Ready to archive and retire:", len(present))
    print("Already archived and retired:", len(already_retired))
    for branch in present:
        print("  READY", branch)
    if not execute:
        print("AUDIT ONLY: no remote tags or branches changed.")
        print("Re-run with --execute to archive and delete these exact refs.")
        return

    expected_input = "DELETE " + str(len(present))
    if input("Type " + expected_input + " to confirm remote deletion: ").strip() != expected_input:
        raise RuntimeError("Confirmation not supplied; no branches deleted")

    # Archive every candidate before deleting any branch.
    for branch in present:
        sha = EXPECTED[branch]
        tag = ARCHIVE_PREFIX + "/" + branch
        tag_ref = "refs/tags/" + tag
        if tag_ref in tags:
            continue
        local_tag = git("rev-parse", "-q", "--verify", tag_ref + "^{commit}", check=False)
        if local_tag.returncode == 0:
            if local_tag.stdout.strip() != sha:
                raise RuntimeError("Conflicting local tag: " + tag)
        else:
            git("tag", tag, sha)
        git("push", "origin", tag_ref + ":" + tag_ref)
        print("  ARCHIVED", branch, flush=True)

    verified_tags = remote_refs("tags")
    for branch in EXPECTED:
        tag_ref = "refs/tags/" + ARCHIVE_PREFIX + "/" + branch
        if verified_tags.get(tag_ref) != EXPECTED[branch]:
            raise RuntimeError("Unverified archive: " + branch)
    if remote_refs("heads").get("refs/heads/main") != main_head:
        raise RuntimeError("Main moved after archiving; stop before deletion")

    for branch in present:
        ref = "refs/heads/" + branch
        git("push", "--force-with-lease=" + ref + ":" + EXPECTED[branch],
            "origin", ":" + ref)
        print("  DELETED", branch, flush=True)

    remaining = remote_refs("heads")
    for branch in EXPECTED:
        if "refs/heads/" + branch in remaining:
            raise RuntimeError("Branch still present after cleanup: " + branch)
    git("fetch", "--prune", "origin")
    print("SUCCESS: archived and retired", len(present), "merged branches.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--execute", action="store_true", help="Archive and remove verified remote branches")
    args = parser.parse_args()
    try:
        main(args.execute)
    except (RuntimeError, EOFError) as exc:
        print("STOP:", exc, file=sys.stderr)
        sys.exit(1)
