# Native Windows release verification. No Docker or hosted CI required.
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
    param([string]$Label, [string]$Program, [string[]]$Argv)
    Write-Host "==> $Label"
    & $Program @Argv
    if ($LASTEXITCODE -ne 0) { throw "$Label failed (exit $LASTEXITCODE)." }
}
$Keys = @('DJANGO_SETTINGS_MODULE','KAKSHYA_LOCAL_TEST_DB_NAME')
$OldEnv = @{}
foreach ($Key in $Keys) { $OldEnv[$Key] = [Environment]::GetEnvironmentVariable($Key,'Process') }
$TempMedia = $null
Push-Location $Root
try {
    if ($Mode -ne 'Safe' -and -not $ConfirmLocalPostgres) {
        throw 'Confirm native local PostgreSQL first; NEVER use a tunnel or production role.'
    }
    Invoke-Checked 'Source and frontend gate' 'cmd.exe' @('/d','/c','scripts\release_acceptance.cmd')
    Invoke-Checked 'Verifier regression tests' 'python' @('-m','unittest','discover','-s','tests','-p','test_no_db_verify.py','-v')
    if ($Mode -eq 'Safe') {
        Invoke-Checked 'Django system checks' 'python' @('backend/manage.py','check')
        Write-Host 'PASS: Safe verification. Runtime, browser and shared Redis gates remain pending.'
        return
    }
    $Unique = [guid]::NewGuid().ToString('N')
    $env:KAKSHYA_LOCAL_TEST_DB_NAME = "test_kakshya_local_$Unique"
    $env:DJANGO_SETTINGS_MODULE = 'kakshya.settings_local_test'
    $TempMedia = Join-Path ([System.IO.Path]::GetTempPath()) "kakshya-test-media-$Unique"
    New-Item -ItemType Directory -Path $TempMedia -ErrorAction Stop | Out-Null
    Invoke-Checked 'Read-only PostgreSQL preflight' 'python' @('scripts/verify_local_postgres_target.py')
    Invoke-Checked 'Migration consistency' 'python' @('backend/manage.py','makemigrations','--check','--dry-run')
    $Targets = @('operations.test_institution_onboarding','classrooms.test_board_turn_revocation',
        'classrooms.test_storage_report','classrooms.test_orphan_storage_audit',
        'classroom_access.test_integrated_classroom_lifecycle','classroom_access.test_board_connection',
        'classroom_access.test_room_pairing','classroom_access.test_room_management',
        'classroom_access.test_room_presence','classroom_access.test_board_memory',
        'classroom_access.test_pin_revocation_lock_order','classroom_access.test_pin_postgres_concurrency',
        'operations.test_emergency_board_recovery','teaching.test_institution_personal_session_boundary',
        'teaching.test_memory_summary_performance','teaching.test_payload_limits','teaching.test_viewport_history')
    if ($Mode -eq 'Full') { $Targets = @('authenticate','classrooms','teaching','operations','classroom_access') }
    Invoke-Checked "Django $Mode disposable PostgreSQL tests" 'python' (@('backend/manage.py','test') + $Targets + @('--noinput','--parallel','1'))
    Write-Host "PASS: $Mode local source, frontend and PostgreSQL tests. Browser and shared Redis remain separate."
}
finally {
    foreach ($Key in $Keys) { [Environment]::SetEnvironmentVariable($Key,$OldEnv[$Key],'Process') }
    if ($TempMedia) { Write-Host "Disposable test media retained for review: $TempMedia" }
    Pop-Location
}
