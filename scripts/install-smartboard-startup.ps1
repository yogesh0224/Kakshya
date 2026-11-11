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

# Store only public startup settings. Never store the board pairing cookie,
# teacher PIN, teacher sign-in, or another account credential here.
$installDir = Join-Path ([Environment]::GetFolderPath("LocalApplicationData")) "Kakshya"
$launcherPath = Join-Path $installDir "start-smartboard.ps1"
$launcherSource = Join-Path $PSScriptRoot "start-smartboard.ps1"
if (-not (Test-Path -LiteralPath $launcherSource -PathType Leaf)) {
    throw "Missing start-smartboard.ps1 next to the installer."
}
Copy-Item -LiteralPath $launcherSource -Destination $launcherPath -Force
@{
    BoardUrl = $url.AbsoluteUri
    BrowserPath = $browserPath
    ProfilePath = $profilePath
} | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $installDir "ClassroomBoard.config.json") -Encoding UTF8

# Use a per-user startup shortcut; the launcher waits for the classroom
# frontend to become reachable before opening the persistent Chromium profile.
$powershellPath = Join-Path $env:SystemRoot "System32\WindowsPowerShell\v1.0\powershell.exe"
if (-not (Test-Path -LiteralPath $powershellPath -PathType Leaf)) {
    throw "Windows PowerShell could not be found."
}
$arguments = '-NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "{0}"' -f $launcherPath
$shell = New-Object -ComObject WScript.Shell
$shortcut = $shell.CreateShortcut($shortcutPath)
$shortcut.TargetPath = $powershellPath
$shortcut.Arguments = $arguments
$shortcut.WorkingDirectory = $installDir
$shortcut.IconLocation = "$browserPath,0"
$shortcut.Description = "Open the Kakshya classroom after the web app is reachable."
$shortcut.Save()

Write-Host "Kakshya board startup installed for the current Windows user."
Write-Host "Browser: $browserPath"
Write-Host "Board URL: $($url.AbsoluteUri)"
Write-Host "Startup shortcut: $shortcutPath"
Write-Host "After Windows sign-in, the launcher waits for Kakshya to be reachable."
Write-Host "Pair this device once on the classroom board. A startup shortcut cannot sign into Windows."
if ($LaunchNow) {
    Start-Process -FilePath $powershellPath -ArgumentList $arguments -WorkingDirectory $installDir
}
