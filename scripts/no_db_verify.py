#!/usr/bin/env python3
"""Read-only repository checks. Never imports Django or connects to a database.

Usage from the Kakshya repository root:
    python scripts/no_db_verify.py

Only source/configuration files are read. No caches, migrations, test databases,
network calls, or application state are created or changed.
"""

from __future__ import annotations

import ast
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE_SUFFIXES = {".py", ".js", ".jsx", ".mjs", ".cjs", ".ts", ".tsx", ".css", ".json", ".yml", ".yaml", ".sh"}
SKIP_DIRS = {
    ".git", ".venv", "venv", "node_modules", "dist", "build", "coverage",
    "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache",
    ".next", "media", "staticfiles", "site-packages", "artifacts",
}
CONFLICT_MARKERS = re.compile(r"(?m)^(?:<{7}(?:\s|$)|={7}\s*$|>{7}(?:\s|$))")


def validate_content(filename: str, content: str) -> list[str]:
    """Inspect source text without executing it; return concise error strings."""
    problems = []
    if CONFLICT_MARKERS.search(content):
        problems.append("unresolved Git merge-conflict marker")
    suffix = Path(filename).suffix.lower()
    if suffix == ".py":
        try:
            ast.parse(content, filename=filename)
        except SyntaxError as error:
            problems.append(f"Python syntax error at line {error.lineno}: {error.msg}")
    elif suffix == ".json":
        try:
            json.loads(content)
        except json.JSONDecodeError as error:
            problems.append(f"JSON syntax error at line {error.lineno}: {error.msg}")
    return problems


def source_files(root: Path):
    """Prune generated and data folders before inspecting tracked-style sources."""
    for directory, folders, filenames in os.walk(root):
        folders[:] = sorted(name for name in folders if name not in SKIP_DIRS)
        for filename in sorted(filenames):
            path = Path(directory) / filename
            if path.suffix.lower() in SOURCE_SUFFIXES and path.is_file():
                yield path


def verify_tree(root: Path) -> tuple[int, list[str]]:
    count = 0
    failures = []
    for path in source_files(root):
        count += 1
        relative = path.relative_to(root).as_posix()
        try:
            content = path.read_text(encoding="utf-8-sig")
        except (OSError, UnicodeError) as error:
            failures.append(f"{relative}: unreadable source ({type(error).__name__})")
            continue
        for problem in validate_content(relative, content):
            failures.append(f"{relative}: {problem}")
    return count, failures


def main() -> int:
    count, failures = verify_tree(ROOT)
    if failures:
        print(f"FAIL: {len(failures)} source issues across {count} files.")
        for failure in failures:
            print("  " + failure)
        return 1
    print(f"PASS: {count} source files inspected; no syntax/conflict-marker errors found.")
    print("Database untouched. This is a static check, not an application test.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
