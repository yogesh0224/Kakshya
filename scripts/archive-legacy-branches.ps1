# Archive old GitHub branches into recoverable Git tags before pruning.
# Windows (from the original Kakshya checkout):
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\archive-legacy-branches.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\archive-legacy-branches.ps1 -Prune
param([switch]$Prune)

$ErrorActionPreference = 'Stop'
$archivePrefix = 'archive/kakshya-2026-10-31'
$originalSha = '7073bd171355f91ac63fa0303552f2af391a134b'
$expected = [ordered]@{
    'content/homepage-feature-copy-20261022'     = '4725b54c87e41fb4b64fc7ba4c6c5289100159c2'
    'ux/centered-loading-experience-20261029'     = '1098f7f25a85ca0d5816477c4030933156af648d'
    'ux/first-teacher-lesson-path-20261028'       = '5d470f9b974183590146e181087a4fc3c8757d05'
    'ux/fix-trust-copy-class-search-20261029'     = 'f6b233d597c8b6956bae53ed06f680dbb2e47d87'
    'ux/honest-nepali-locale-20261029'            = '08c5cccc00496c766f9f95f71d681d2cd8c5cfe6'
    'ux/local-acceptance-all-audit-20261029'      = 'ddbb3b39873bee0f43c77577fc50016baded634e'
    'ux/nepali-class-join-flow-20261029'          = '00745a2c0230bc400f5642eba0540c52fc6e61aa'
    'ux/nepali-classes-directory-20261029'       = '11d8d4543abf3038b442bff9918f1d921865993c'
    'ux/nepali-lesson-preflight-20261029'         = '6f5040e3c0748339683f2ee9a5793adf48ceade5'
    'ux/nepali-teaching-onboarding-20261029'      = 'a3751dca0a50fff9e3c56ee26b1c9b7e07f9f785'
    'ux/pending-class-requests-20261029'         = '12cded6361be9a813fd5a91f398cacc18abba969'
    'ux/readable-page-type-20261029'              = '5b72b887446315773d8a75799abbc92790e7cb55'
    'ux/retire-unwired-demo-search-20261029'      = 'f99e2b036356f7a5c1298fa29b5995cedea5a156'
    'ux/settings-account-security-20261029'      = '166190816ad918ef6853b2ffe5fe783132e8834d'
    'ux/settings-account-security-main-20261029' = '1786a151d4afb3f5b59f9516a27a3ee7a413e4cc'
    'ux/workspace-accessibility-actions-20261029'= 'fefb0a79e27726513a8247ad4589c6278ce4d70c'
}

function RequireSuccess([string]$action) {
    if ($LASTEXITCODE -ne 0) { throw "$action failed (exit $LASTEXITCODE)." }
}

function RemoteSha([string]$kind, [string]$name) {
    $ref = "refs/$kind/$name"
    $lines = @(& git ls-remote origin $ref)
    RequireSuccess "Inspect $ref"
    $pattern = '^([0-9a-f]{40})\s+' + [regex]::Escape($ref) + '$'
    $matches = @($lines | Where-Object { $_ -match $pattern })
    if ($matches.Count -ne 1) { throw "Expected exactly one remote $ref; got $($matches.Count)." }
    return ($matches[0] -split '\s+')[0].ToLowerInvariant()
}

$root = (& git rev-parse --show-toplevel)
RequireSuccess 'Find Git root'
Set-Location $root.Trim()
$remoteUrl = (& git remote get-url origin)
RequireSuccess 'Read origin URL'
if ($remoteUrl -notmatch 'github\.com[:/]yogesh0224/Kakshya(\.git)?$') {
    throw "Refusing to modify unexpected remote: $remoteUrl"
}
$current = (& git branch --show-current).Trim()
RequireSuccess 'Check branch'
if ($current -ne 'main') { throw 'Run from main in the original Kakshya checkout.' }
$dirty = @(& git status --porcelain --untracked-files=no)
RequireSuccess 'Check tracked changes'
if (($dirty -join '').Trim()) { throw 'Commit or stash tracked changes before archiving.' }

Write-Host 'Fetching current branch references...'
& git fetch origin
RequireSuccess 'Fetch origin'
$localHead = (& git rev-parse HEAD).Trim()
RequireSuccess 'Read HEAD'
$remoteMain = RemoteSha 'heads' 'main'
if ($localHead -ne $remoteMain) { throw 'Run git pull --ff-only origin main first.' }

foreach ($entry in $expected.GetEnumerator()) {
    $actual = RemoteSha 'heads' $entry.Key
    if ($actual -ne $entry.Value) {
        throw "Branch moved since audit: $($entry.Key). Re-audit required before cleanup."
    }
}

& git cat-file -e "$originalSha^{commit}" 2>$null
RequireSuccess 'Verify original 7073bd1 history'
$items = [ordered]@{ 'original-main-7073bd1' = $originalSha }
foreach ($entry in $expected.GetEnumerator()) { $items[$entry.Key] = $entry.Value }

Write-Host "Archiving $($items.Count) historical refs as Git tags..."
foreach ($entry in $items.GetEnumerator()) {
    $tag = "$archivePrefix/$($entry.Key)"
    & git show-ref --verify --quiet "refs/tags/$tag"
    if ($LASTEXITCODE -ne 0) {
        & git tag $tag $entry.Value
        RequireSuccess "Create local tag $tag"
    }
    $localTagSha = (& git rev-parse "refs/tags/$tag^{commit}").Trim()
    RequireSuccess "Verify local tag $tag"
    if ($localTagSha -ne $entry.Value) { throw "Unexpected local archive tag: $tag" }
    $remoteLines = @(& git ls-remote --tags origin "refs/tags/$tag")
    RequireSuccess "Inspect remote tag $tag"
    if ($remoteLines.Count -gt 0) {
        $remoteTagSha = ($remoteLines[0] -split '\s+')[0].ToLowerInvariant()
        if ($remoteTagSha -ne $entry.Value) { throw "Remote tag conflicts: $tag" }
    } else {
        & git push origin "refs/tags/${tag}:refs/tags/${tag}"
        RequireSuccess "Push tag $tag"
    }
}

foreach ($entry in $items.GetEnumerator()) {
    $tag = "$archivePrefix/$($entry.Key)"
    if ((RemoteSha 'tags' $tag) -ne $entry.Value) { throw "Unverified archive tag $tag" }
}
Write-Host "Verified all $($items.Count) remote archive tags."

if (-not $Prune) {
    Write-Host 'Archiving complete. No branches deleted.'
    Write-Host 'Run npm run check, then rerun with -Prune to clean up 16 reviewed remote branches.'
    exit 0
}

Write-Host 'Running local frontend check before pruning...'
& npm.cmd run check
RequireSuccess 'npm run check'
foreach ($entry in $expected.GetEnumerator()) {
    if ((RemoteSha 'heads' $entry.Key) -ne $entry.Value) {
        throw "Branch changed during tests: $($entry.Key). Nothing deleted."
    }
}

Write-Host 'Deleting the 16 legacy branch names; all histories remain archived in tags...'
foreach ($entry in $expected.GetEnumerator()) {
    & git push origin --delete $entry.Key
    RequireSuccess "Delete branch $($entry.Key)"
}
& git fetch origin --prune
RequireSuccess 'Prune remote-tracking refs'
Write-Host "Done: main retained, all $($items.Count) archive tags preserved."
Write-Host "Original history tag: $archivePrefix/original-main-7073bd1"
