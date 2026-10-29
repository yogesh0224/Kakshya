#!/usr/bin/env bash
# Audited one-time branch cleanup. Dry-run unless --execute is explicitly chosen.
set -euo pipefail
mode="${1:---dry-run}"
if [[ "$#" -gt 1 || ( "$mode" != "--dry-run" && "$mode" != "--execute" ) ]]; then
  echo "Usage: bash scripts/cleanup-legacy-branches.sh [--dry-run|--execute]" >&2
  exit 2
fi
git rev-parse --is-inside-work-tree >/dev/null
remote="$(git remote get-url origin)"
case "$remote" in
  https://github.com/yogesh0224/Kakshya|https://github.com/yogesh0224/Kakshya.git|git@github.com:yogesh0224/Kakshya|git@github.com:yogesh0224/Kakshya.git|ssh://git@github.com/yogesh0224/Kakshya.git) ;;
  *) echo "Refusing: origin is not yogesh0224/Kakshya: $remote" >&2; exit 1 ;;
esac
candidates=(
  chore/audited-branch-cleanup-20261021
  chore/cleanup-stale-branches-verified-20261021
  chore/retire-dormant-ui-150-20261021
  feat/batch-past-lessons-memory-reuse-131-132-133
  feat/batch-settings-support-stale-links-152-154
  feat/batch-student-find-study-follow-135-136-137
  feat/batch-teaching-performance-link-recovery-134-148-154
  feat/class-memory-search-bookmarks-v1
  feat/classroom-materials-management-v1
  feat/classroom-resource-preview-rename-73-20261021
  feat/teacher-memory-bookmarks-75-20261021
  fix/admin-action-safety-153-20261021
  fix/auth-public-accessibility-151-20261021
  fix/livekit-diagnostics-student-stage
  fix/memory-bookmark-navigation-race-20261021
  fix/verified-browser-suite-preview-recovery-149-74-20261021
  fix/verified-classroom-support-recovery-20261021
  integration/realtime-classroom-communication-v1
  integration/realtime-classroom-media-v1
  performance/classroom-efficiency-v1
  test/classroom-hydration-browser-regression-149-20261021
  test/dense-pdf-pptx-vision-74-20261021
  test/extended-memory-revisits-75-20261021
  test/offline-ink-saved-refresh-20261021
  test/offline-save-two-tab-149-74-80-20261021
  test/real-browser-roles-149-20261021
  test/vision-resilience-dense-memory-200-201-202-20261021
)
heads="$(git ls-remote --heads origin)"
existing=()
expected_heads=()
for branch in "${candidates[@]}"; do
  case "$branch" in
    main|master)
      echo "Refusing protected branch $branch" >&2; exit 1 ;;
  esac
  # Capture the exact remote SHA. Ref deletion will fail closed if anyone
  # pushes new work to one of these names after the audit.
  expected="$(awk -F '\t' -v ref="refs/heads/$branch" '$2 == ref { print $1; exit }' <<< "$heads")"
  if [[ -n "$expected" ]]; then
    existing+=("$branch")
    expected_heads+=("$expected")
  fi
done
echo "Remote: $remote"
echo "Existing audited candidates: ${#existing[@]} of ${#candidates[@]}"
printf '  %s\n' "${existing[@]}"
if [[ "$mode" == "--dry-run" || "${#existing[@]}" -eq 0 ]]; then
  echo "No branches deleted. Run with --execute only after reviewing this list."
  exit 0
fi
if [[ ! -t 0 ]]; then echo "Interactive confirmation required." >&2; exit 1; fi
echo "WARNING: this removes remote refs, not just local tracking branches."
read -r -p "Type DELETE ${#existing[@]} to proceed: " answer
if [[ "$answer" != "DELETE ${#existing[@]}" ]]; then
  echo "Cancelled."
  exit 1
fi
for index in "${!existing[@]}"; do
  branch="${existing[$index]}"
  expected="${expected_heads[$index]}"
  git push --force-with-lease="refs/heads/$branch:$expected" origin ":refs/heads/$branch"
done
git fetch --prune origin
echo "Audited remote cleanup complete."
