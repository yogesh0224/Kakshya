#!/usr/bin/env python3
"""One-shot, fail-closed retirement of exact verified GitHub branch refs.

Runs in a disposable GitHub Actions checkout, never on a developer's machine.
Every candidate tip is proven to be in main and preserved as a verified remote
lightweight tag before deleting its branch ref with Git's SHA-specific lease.
Never target main, active integration, divergent branches, or open PR heads.
"""
import argparse
import json
import os
import subprocess
import sys
import urllib.request

REPO = "yogesh0224/Kakshya"
VERIFIED_MAIN_ANCESTOR = "1b1d025caf46c30a0cfed9509f43af0eb5399d0b"
ARCHIVE_PREFIX = "archive/kakshya-integrated-2026-11-04"
EXPECTED = {
    "feat/isolated-pptx-pdf-preview-worker-20261102": "4311316e6f9ed5ab4ea405d13403c202aebae6cc",
    "feat/learner-pending-class-requests-20261102": "2de892feadb08d982160b8dae0e5b93c22ca5805",
    "feat/library-safe-delete-and-ux-20261103": "e625bef06a6b897065e5d96cbfad5856a558e7f8",
    "feat/pptx-rich-text-manifest-20261102": "bd76bd80ec4670f3ab825250823f4e5ddea8f312",
    "feat/presentation-slide-first-memory-20261102": "56128c0dc83392792375c97b9f9e5c45e773298c",
    "feat/teacher-single-bar-projector-focus-20261102": "85ec4c788be381eeb4deae68e7f0a3a4b93293bd",
    "fix/managed-teacher-directory-after-password-20261103": "34721a04981c92280e98574a5044366b0d50e538",
    "fix/snapshot-only-class-memory-retention-20261103": "72c8e3f07febc2f543cf88947bad282de20a0bc5",
    "fix/student-memory-enrollment-route-20261101": "f9b3a87ca1464aff721b06e704b0c2806dbf8324",
    "integration/api-timing-gate-20261103": "283494cfd4d83da9283bdd94abbc0b714426df4c",
    "integration/release-consolidation-20261101": "ef3ca76943bb4b8b2a4a255742433e27958504b1",
    "integration/student-memory-browser-repairs-20261101": "5fe8235575196bd87105ff08520bc35734902d9a",
    "integration/verified-20261103": "0c51ccd4ced71b83825c343e3a1dab47147c2229",
    "perf/batched-memory-on-summary-integration-20261103": "f0a244811c7cd650b8f877bacc020af847f3030c",
    "perf/class-memory-pg-summary-comparison-20261103": "2477eb9093aa729bebb3a91cdc4a788fb9ebc731",
    "perf/class-memory-summary-pages-20261103": "0ca7d7c67786273d7f9a12eadd0c13fb1dd7918b",
    "perf/class-memory-upload-budgets-gzip-20261103": "4ed8da008551b1758f4fd3dde6f092401a9627ce",
    "perf/exact-memory-detail-replay-20261103": "1fb18647cba222882cc449db6f7b4bab048ef640",
    "perf/institution-class-list-batched-teachers-20261102": "23c70602036164d9c8255e6bff37d2e14ed7aa92",
    "perf/teacher-overview-lightweight-memory-20261103": "79beb82ea341f204b05a99bd387c897f6fce2b05",
    "test/browser-layout-preflight-diagnostics-20261103": "bf31643960e1159375476adf8df089419821f972",
    "test/library-memory-privacy-replay-20261103": "7687fb642e43241a4a80d41898b02e0a000208fe"
}


def git(*args, allow_failure=False):
    proc = subprocess.run(
        ["git", *args], text=True, capture_output=True, check=False,
    )
    if proc.returncode and not allow_failure:
        raise RuntimeError(
            "git " + " ".join(args) + " failed (" + str(proc.returncode)
            + "): " + proc.stderr.strip()
        )
    return proc


def exact_remote_ref(ref):
    result = git("ls-remote", "--refs", "origin", ref).stdout.strip().splitlines()
    if not result:
        return None
    if len(result) != 1:
        raise RuntimeError("Ambiguous remote ref " + ref)
    sha, actual = result[0].split("\t", 1)
    if actual != ref or len(sha) != 40:
        raise RuntimeError("Unexpected remote ref: " + result[0])
    return sha.lower()


def open_pr_branches():
    token = os.environ.get("GH_TOKEN")
    if not token:
        raise RuntimeError("No scoped GitHub Actions token")
    active = set()
    for page in range(1, 12):
        url = ("https://api.github.com/repos/" + REPO
               + "/pulls?state=open&per_page=100&page=" + str(page))
        request = urllib.request.Request(url, headers={
            "Authorization": "Bearer " + token,
            "Accept": "application/vnd.github+json",
            "X-GitHub-Api-Version": "2022-11-28",
            "User-Agent": "kakshya-branch-retirement",
        })
        with urllib.request.urlopen(request, timeout=30) as response:
            records = json.load(response)
        if not isinstance(records, list):
            raise RuntimeError("Open PR lookup response was not a list")
        for pr in records:
            origin = (pr.get("head", {}).get("repo") or {}).get("full_name")
            if origin == REPO:
                active.add(pr["head"]["ref"])
        if len(records) < 100:
            return active
    raise RuntimeError("Too many open PRs to audit safely")


def archive_ref(branch):
    return "refs/tags/" + ARCHIVE_PREFIX + "/" + branch


def branch_ref(branch):
    return "refs/heads/" + branch


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--mode", choices=("audit", "execute"), default="audit")
    args = parser.parse_args()
    if os.environ.get("GITHUB_REPOSITORY") != REPO:
        raise RuntimeError("Wrong GitHub repository")
    if len(EXPECTED) != 22 or any(
        n in ("main", "master", "integration/verified-plus-teacher-memory-20261103")
        for n in EXPECTED
    ):
        raise RuntimeError("Allowlist is invalid")
    if args.mode == "execute" and (
        os.environ.get("GITHUB_REF") != "refs/heads/main"
        or os.environ.get("GITHUB_EVENT_NAME") not in ("push", "workflow_dispatch")
    ):
        raise RuntimeError("Remote cleanup may run only on main")

    head = git("rev-parse", "HEAD").stdout.strip()
    if git("merge-base", "--is-ancestor", VERIFIED_MAIN_ANCESTOR, head,
           allow_failure=True).returncode:
        raise RuntimeError("Checked-out HEAD lacks required verified release commit")
    main_tip = exact_remote_ref("refs/heads/main")
    if args.mode == "execute" and head != main_tip:
        raise RuntimeError("main moved since this workflow started")

    pr_heads = open_pr_branches()
    if pr_heads.intersection(EXPECTED):
        raise RuntimeError(
            "An audited candidate now has an open PR: "
            + ", ".join(sorted(pr_heads.intersection(EXPECTED)))
        )
    present = []
    removed = []
    for branch, sha in EXPECTED.items():
        current = exact_remote_ref(branch_ref(branch))
        archived = exact_remote_ref(archive_ref(branch))
        if archived is not None and archived != sha:
            raise RuntimeError("Conflicting archive tag for " + branch)
        if current is None:
            if archived != sha:
                raise RuntimeError("Branch missing without verified archive: " + branch)
            removed.append(branch)
            continue
        if current != sha:
            raise RuntimeError("Branch moved; re-audit before cleanup: " + branch)
        if git("cat-file", "-e", sha + "^{commit}", allow_failure=True).returncode:
            raise RuntimeError("Missing commit object for " + branch)
        if git("merge-base", "--is-ancestor", sha, head,
               allow_failure=True).returncode:
            raise RuntimeError("Not an ancestor of verified main: " + branch)
        present.append(branch)

    print("Verified repository:", REPO, flush=True)
    print("Verified main:", head, flush=True)
    print("Exact candidate tips in main:", len(present), flush=True)
    print("Already archived and retired:", len(removed), flush=True)
    for branch in present:
        print("  ready:", branch, EXPECTED[branch][:12], flush=True)
    if args.mode == "audit":
        print("AUDIT ONLY. No tags created or branches deleted.", flush=True)
        return

    # Phase 1: archive every surviving candidate before deleting ANY branch.
    for branch in present:
        tag = archive_ref(branch)
        if exact_remote_ref(tag) is None:
            git("tag", tag[len("refs/tags/"):], EXPECTED[branch])
            git("push", "origin", tag)
        if exact_remote_ref(tag) != EXPECTED[branch]:
            raise RuntimeError("Archive verification failed for " + branch)
        print("  archived:", tag, flush=True)

    # Phase 2: verify EVERY candidate archive and lease again.
    for branch in EXPECTED:
        if exact_remote_ref(archive_ref(branch)) != EXPECTED[branch]:
            raise RuntimeError("Archive verification lost for " + branch)
    for branch in present:
        if exact_remote_ref(branch_ref(branch)) != EXPECTED[branch]:
            raise RuntimeError("Branch moved during archival: " + branch)
    if exact_remote_ref("refs/heads/main") != head:
        raise RuntimeError("main changed during archival")

    # Phase 3: compare-and-delete. A changed SHA fails closed at GitHub.
    for branch in present:
        expected = EXPECTED[branch]
        git(
            "push", "--force-with-lease=" + branch_ref(branch) + ":" + expected,
            "origin", ":" + branch_ref(branch),
        )
        if exact_remote_ref(branch_ref(branch)) is not None:
            raise RuntimeError("Branch still exists after deletion: " + branch)
        print("  retired:", branch, flush=True)
    print("SUCCESS: Retired", len(present), "branch names; all archived.", flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("STOP: " + str(error), file=sys.stderr, flush=True)
        sys.exit(1)
