"""Read-only inventory of committed Kakshya files; no Django or DB access."""
import argparse
import json
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.check_output(["git", "-C", str(ROOT), *args])


def parse_tree(raw):
    """Parse NUL-delimited git ls-tree -r -l output, including unusual paths."""
    for record in raw.split(b"\0"):
        if not record:
            continue
        metadata, path = record.split(b"\t", 1)
        mode, kind, _sha, size = metadata.split()
        if kind != b"blob":
            continue
        yield {"path": path.decode("utf-8", errors="surrogateescape"),
               "bytes": int(size), "mode": mode.decode("ascii")}


def summarize(entries, top=20):
    if top < 0:
        raise ValueError("top must be non-negative")
    rows = list(entries)
    groups = {}
    for row in rows:
        path = row["path"]
        group = path.split("/", 1)[0] if "/" in path else "(root)"
        totals = groups.setdefault(group, {"files": 0, "bytes": 0})
        totals["files"] += 1
        totals["bytes"] += row["bytes"]
    source = [row for row in rows if row["path"].startswith(("src/", "backend/"))
              and row["path"].endswith((".py", ".js", ".jsx", ".css"))
              and "/migrations/" not in row["path"]
              and not row["path"].rsplit("/", 1)[-1].startswith("test")
              and row["mode"] in ("100644", "100755")]
    return {
        "tracked_files": len(rows),
        "tracked_blob_bytes": sum(row["bytes"] for row in rows),
        "groups": dict(sorted(groups.items())),
        "largest_source_files": sorted(source, key=lambda row: (-row["bytes"], row["path"]))[:top],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--top", type=int, default=20)
    args = parser.parse_args()
    if not 0 <= args.top <= 100:
        parser.error("--top must be between 0 and 100")
    # Resolve once: concurrent branch movement cannot mix two snapshots.
    commit = git("rev-parse", "--verify", "HEAD").decode("ascii").strip()
    report = summarize(parse_tree(git("ls-tree", "-r", "-l", "-z", commit)), args.top)
    report["commit"] = commit
    report["scope"] = "Committed Git blobs only; not runtime, disk, bundle, or billing measurements."
    print(json.dumps(report, indent=2, ensure_ascii=True))


if __name__ == "__main__":
    main()
