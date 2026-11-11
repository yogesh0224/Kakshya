# Starts a dedicated Kakshya board only after the web app is reachable.
# Installed into the current Windows user's LocalAppData by the setup script.
# A visible, ordinary PowerShell window reports connectivity failures; no
# system services, admin tasks or Windows policies are changed.
[CmdletBinding()]
param()

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$configPath = Join-Path $PSScriptRoot 'ClassroomBoard.config.json'
if (-not (Test-Path -LiteralPath $configPath -PathType Leaf)) {
    throw 'Kakshya board configuration is missing. Reinstall startup from your coordinator setup.'
}
$config = Get-Content -LiteralPath $configPath -Raw | ConvertFrom-Json
$boardUrl = [string]$config.BoardUrl
$browserPath = [string]$config.BrowserPath
$profilePath = [string]$config.ProfilePath

[Uri]$uri = $null
if (-not [Uri]::TryCreate($boardUrl, [UriKind]::Absolute, [ref]$uri)) {
    throw 'Kakshya classroom URL is invalid.'
}
$isLocal = $uri.Scheme -eq 'http' -and $uri.Host -in @('localhost', '127.0.0.1')
if (($uri.Scheme -ne 'https' -and -not $isLocal) -or
    $uri.AbsolutePath.TrimEnd('/') -ne '/classroom' -or
    $uri.UserInfo -or $uri.Query -or $uri.Fragment) {
    throw 'Kakshya classroom URL must be HTTPS /classroom (or localhost for development).'
}
if (-not (Test-Path -LiteralPath $browserPath -PathType Leaf)) {
    throw 'Kakshya board browser was not found. Reinstall startup.'
}
if ([string]::IsNullOrWhiteSpace($profilePath)) {
    throw 'Kakshya board browser profile is missing.'
}
New-Item -ItemType Directory -Force -Path $profilePath | Out-Null

Write-Host 'Kakshya classroom: checking connection...' -ForegroundColor Cyan
while ($true) {
    try {
        # GET checks that the page itself is being served, not merely that
        # the port accepts TCP. Retry until the web app can actually load.
        $response = Invoke-WebRequest -Uri $uri.AbsoluteUri -Method Get -UseBasicParsing -TimeoutSec 6 -MaximumRedirection 3
        if ([int]$response.StatusCode -ge 200 -and [int]$response.StatusCode -lt 400) {
            break
        }
    } catch {
        Write-Host 'Kakshya is not reachable yet. Retrying in 10 seconds...'
    }
    Start-Sleep -Seconds 10
}

# Chromium requires quoted arguments when the persistent profile path has
# spaces (common for Windows user folders). This account is room-only.
$arguments = '--app="{0}" --start-fullscreen --user-data-dir="{1}" --no-first-run' -f $uri.AbsoluteUri, $profilePath
Start-Process -FilePath $browserPath -ArgumentList $arguments -WorkingDirectory (Split-Path -Parent $browserPath)
Write-Host 'Kakshya classroom opened.'
