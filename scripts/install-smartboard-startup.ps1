# Install on the physical Windows smartboard, as its dedicated Windows user.
# Creates only a per-user Startup shortcut. Never modifies Windows services,
# Task Scheduler, browser policies, personal accounts or the deployment.
[CmdletBinding()]
param(
    [string]$BoardUrl,
    [ValidateSet("Edge", "Chrome")]
    [string]$Browser = "Edge",
    [switch]$Remove,
    [switch]$LaunchNow
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

if ($env:OS -ne "Windows_NT") {
    throw "This setup is only supported on Windows."
}

$startup = [Environment]::GetFolderPath("Startup")
$shortcutPath = Join-Path $startup "Kakshya Classroom Board.lnk"

if ($Remove) {
    if (Test-Path -LiteralPath $shortcutPath) {
        Remove-Item -LiteralPath $shortcutPath
    }
    Write-Host "Kakshya automatic startup disabled for this Windows user."
    Write-Host "The dedicated browser profile was preserved. Unpair the board in Kakshya before retiring the device."
    return
}

if ([string]::IsNullOrWhiteSpace($BoardUrl)) {
    throw "Provide -BoardUrl 'https://your-kakshya-site/classroom'."
}
[Uri]$url = $null
if (-not [Uri]::TryCreate($BoardUrl, [UriKind]::Absolute, [ref]$url)) {
    throw "BoardUrl must be a valid absolute URL."
}
$isLocalHttp = $url.Scheme -eq "http" -and $url.Host -in @("localhost", "127.0.0.1")
if (($url.Scheme -ne "https" -and -not $isLocalHttp) -or
    $url.AbsolutePath.TrimEnd("/") -ne "/classroom" -or
    $url.Query -or $url.Fragment -or $url.UserInfo) {
    throw "Use an HTTPS /classroom URL (HTTP is allowed only for localhost development). No URL credentials or query parameters."
}

$browserName = if ($Browser -eq "Edge") { "msedge.exe" } else { "chrome.exe" }
$subPath = if ($Browser -eq "Edge") {
    "Microsoft\Edge\Application\msedge.exe"
} else {
    "Google\Chrome\Application\chrome.exe"
}

$browserPath = $null
foreach ($base in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LocalAppData)) {
    if (-not $base) { continue }
    $candidate = Join-Path $base $subPath
    if (Test-Path -LiteralPath $candidate -PathType Leaf) {
        $browserPath = $candidate
        break
    }
}
if (-not $browserPath) {
    $command = Get-Command $browserName -ErrorAction SilentlyContinue
    if ($command) { $browserPath = $command.Source }
}
if (-not $browserPath) {
    throw "$Browser is not installed for this user. Install the browser and retry."
}

# A dedicated persistent profile keeps the restricted, HttpOnly room cookie
# after a restart. Edge kiosk/InPrivate would discard it at browser close.
$profilePath = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "Kakshya\ClassroomBoardProfile"
New-Item -ItemType Directory -Force -Path $profilePath | Out-Null

$arguments = '--app="{0}" --start-fullscreen --user-data-dir="{1}" --no-first-run' -f $url.AbsoluteUri, $profilePath
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $browserPath
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = Split-Path -Parent $browserPath
$shortcut.IconLocation = "$browserPath,0"
$shortcut.Description = "Open the Kakshya classroom board after Windows sign-in."
$shortcut.Save()

Write-Host "Kakshya board startup installed for the current Windows user."
Write-Host "Browser: $browserPath"
Write-Host "Board URL: $($url.AbsoluteUri)"
Write-Host "Startup shortcut: $shortcutPath"
Write-Host "The device must sign in to Windows and have network access. Pair it once on the opened board."
if ($LaunchNow) {
    Start-Process -FilePath $browserPath -ArgumentList $arguments
}
