# Kakshya: native Windows checks, no Docker, Railway or GitHub-hosted runners.
# Usage from the repository root:
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1 -Mode Focused -ConfirmLocalPostgres
#   powershell -NoProfile -ExecutionPolicy Bypass -File scripts\verify_local_windows.ps1 -Mode Full -ConfirmLocalPostgres
[CmdletBinding()]
param(
    [ValidateSet('Safe', 'Focused', 'Full')]
    [string]$Mode = 'Safe',
    [switch]$ConfirmLocalPostgres
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$Root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path

function Invoke-Checked {
    param(
        [string]$Label,
        [string]$Program,
        [string[]]$Argv
    )
    Write-Host ""
    Write-Host "==> $Label" -ForegroundColor Cyan
    & $Program @Argv
    if ($LASTEXITCODE -ne 0) {
        throw "$Label failed (exit code $LASTEXITCODE). Stopped; no later checks were run."
    }
}

$OverrideNames = @(
    'DJANGO_SETTINGS_MODULE',
    'KAKSHYA_LOCAL_TEST_DB_NAME',
    'KAKSHYA_REDIS_URL',
    'KAKSHYA_STORAGE_BACKEND',
    'KAKSHYA_MEDIA_ROOT'
)
$OldEnv = @{}
foreach ($Key in $OverrideNames) {
    $OldEnv[$Key] = [Environment]::GetEnvironmentVariable($Key, 'Process')
}
$TempMedia = $null

Push-Location $Root
try {
    if (($Mode -ne 'Safe') -and (-not $ConfirmLocalPostgres)) {
        throw "Django database tests require -ConfirmLocalPostgres. Confirm backend/.env points to your own native local PostgreSQL, NEVER Railway or a tunnel."
    }

    Invoke-Checked 'Read-only source verification' 'python' @('scripts/no_db_verify.py')
    Invoke-Checked 'Read-only verification regression tests' 'python' @(
        '-m', 'unittest', 'discover', '-s', 'tests', '-p', 'test_no_db_verify.py', '-v'
    )
    Invoke-Checked 'Frontend tests and production build' 'npm' @('run', 'check')
    Invoke-Checked 'Django system checks (no migrations)' 'python' @('backend/manage.py', 'check')

    if ($Mode -eq 'Safe') {
        Write-Host ""
        Write-Host "PASS: source, frontend and Django system checks." -ForegroundColor Green
        Write-Host "No database tests or schema changes were performed."
        return
    }

    # All overrides are process-local; the original development database,
    # media folder and Redis configuration are never used by this test run.
    $Unique = [guid]::NewGuid().ToString('N')
    $env:KAKSHYA_LOCAL_TEST_DB_NAME = "test_kakshya_local_$Unique"
    $env:DJANGO_SETTINGS_MODULE = 'kakshya.settings_local_test'
    $env:KAKSHYA_REDIS_URL = ''
    $env:KAKSHYA_STORAGE_BACKEND = 'local'
    $TempMedia = Join-Path ([System.IO.Path]::GetTempPath()) "kakshya-test-media-$Unique"
    $env:KAKSHYA_MEDIA_ROOT = $TempMedia

    # This is a read-only query on your locally configured base database.
    # Abort rather than let --noinput destroy an already-existing test DB.
    $Inspect = @'
from django.db import connection
db = connection.settings_dict
print("Local PostgreSQL:", db["HOST"], db["PORT"], db["NAME"])
print("Disposable test DB:", db["TEST"]["NAME"])
cursor = connection.cursor()
cursor.execute("SELECT 1 FROM pg_database WHERE datname = %s", [db["TEST"]["NAME"]])
existing = cursor.fetchone()
cursor.close()
assert existing is None, "Disposable test DB name already exists. Refusing to replace or drop it."
'@
    $Inspect = ($Inspect -replace "\r?\n", "; ")
    Invoke-Checked 'Verify local PostgreSQL target and unique unused test DB (read-only)' 'python' @(
        'backend/manage.py', 'shell', '-c', $Inspect
    )
    Invoke-Checked 'Check migrations match models (read-only)' 'python' @(
        'backend/manage.py', 'makemigrations', '--check', '--dry-run'
    )

    $Targets = @('operations.test_institution_onboarding')
    if ($Mode -eq 'Full') {
        $Targets = @('authenticate', 'classrooms', 'teaching', 'operations', 'classroom_access')
    }
    $TestArguments = @('backend/manage.py', 'test') + $Targets + @('--noinput')
    Invoke-Checked "Django $Mode integration tests on disposable PostgreSQL" 'python' $TestArguments

    Write-Host ""
    Write-Host "PASS: $Mode local verification completed." -ForegroundColor Green
    Write-Host "Django's test runner created and cleaned up only the unique disposable test DB."
    Write-Host "The development and production databases were not migrated by this script."
}
finally {
    foreach ($Key in $OverrideNames) {
        [Environment]::SetEnvironmentVariable($Key, $OldEnv[$Key], 'Process')
    }
    if ($TempMedia -and (Test-Path -LiteralPath $TempMedia)) {
        Remove-Item -LiteralPath $TempMedia -Force -Recurse
    }
    Pop-Location
}
