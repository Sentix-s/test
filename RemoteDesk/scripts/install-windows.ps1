<#
.SYNOPSIS
  Builds and installs RemoteDesk Host on this Windows 10/11 PC (per-user, no admin needed
  except for the optional firewall rule).

.DESCRIPTION
  1. Makes sure the .NET 10 SDK is available (installs it with winget, or with Microsoft's
     dotnet-install script for the current user).
  2. Downloads FFmpeg 6.1.1 (H.264 encoders, SHA-256 pinned) via fetch-ffmpeg.ps1.
  3. Publishes RemoteDesk Host to %LOCALAPPDATA%\Programs\RemoteDesk.
  4. Adds a Start menu shortcut, optionally a firewall rule for PRIVATE networks only, and starts it.

  Nothing runs hidden: RemoteDesk shows a tray icon, every new phone must be approved on this
  PC, and a red bar is shown while the PC is being controlled.
#>
[CmdletBinding()]
param(
    [string]$InstallDir = (Join-Path $env:LOCALAPPDATA 'Programs\RemoteDesk'),
    [switch]$SkipFirewall
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$root = Split-Path -Parent $PSScriptRoot
$project = Join-Path $root 'WindowsHost\RemoteDesk.Host.Windows\RemoteDesk.Host.Windows.csproj'

function Step($text) { Write-Host ""; Write-Host "==> $text" -ForegroundColor Cyan }

if ([Environment]::OSVersion.Version.Build -lt 19041) { throw 'RemoteDesk needs Windows 10 version 2004 (build 19041) or Windows 11.' }

# ---------------------------------------------------------------- .NET SDK
Step 'Checking the .NET 10 SDK'
function Find-Dotnet {
    $candidates = @('dotnet', (Join-Path $env:ProgramFiles 'dotnet\dotnet.exe'), (Join-Path $env:LOCALAPPDATA 'Microsoft\dotnet\dotnet.exe'))
    foreach ($c in $candidates) {
        try {
            $sdks = & $c --list-sdks 2>$null
            if ($LASTEXITCODE -eq 0 -and ($sdks | Where-Object { $_ -match '^10\.' })) { return $c }
        } catch { }
    }
    return $null
}
$dotnet = Find-Dotnet
if (-not $dotnet) {
    if (Get-Command winget -ErrorAction SilentlyContinue) {
        Write-Host 'Installing the .NET 10 SDK with winget (Microsoft package)...'
        winget install --id Microsoft.DotNet.SDK.10 --exact --silent --accept-source-agreements --accept-package-agreements | Out-Host
        $env:PATH = [Environment]::GetEnvironmentVariable('PATH', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('PATH', 'User')
        $dotnet = Find-Dotnet
    }
    if (-not $dotnet) {
        Write-Host 'Installing the .NET 10 SDK for the current user (dotnet-install.ps1 from Microsoft)...'
        $installer = Join-Path $env:TEMP 'dotnet-install.ps1'
        Invoke-WebRequest -Uri 'https://dot.net/v1/dotnet-install.ps1' -OutFile $installer -UseBasicParsing
        & $installer -Channel 10.0 -InstallDir (Join-Path $env:LOCALAPPDATA 'Microsoft\dotnet') | Out-Host
        $dotnet = Find-Dotnet
    }
    if (-not $dotnet) { throw 'Could not install the .NET 10 SDK. Install it from https://dotnet.microsoft.com/download/dotnet/10.0 and run this script again.' }
}
Write-Host "Using $dotnet"

# ---------------------------------------------------------------- FFmpeg
Step 'Getting FFmpeg (H.264 encoder: NVIDIA NVENC / Intel QSV / AMD AMF / software x264)'
& (Join-Path $PSScriptRoot 'fetch-ffmpeg.ps1')

# ---------------------------------------------------------------- build
Step 'Building RemoteDesk Host (takes a minute or two the first time)'
$running = Get-Process -Name 'RemoteDesk.Host' -ErrorAction SilentlyContinue
if ($running) {
    Write-Host 'Closing the running RemoteDesk Host...'
    $running | Stop-Process -Force
    Start-Sleep -Seconds 2
}
& $dotnet publish $project -c Release -r win-x64 --self-contained true -p:PublishReadyToRun=false -o $InstallDir --nologo
if ($LASTEXITCODE -ne 0) { throw "Build failed (exit code $LASTEXITCODE). Scroll up for the error." }
$exe = Join-Path $InstallDir 'RemoteDesk.Host.exe'
if (-not (Test-Path $exe)) { throw "Build finished but $exe is missing." }

# ---------------------------------------------------------------- smoke test
Step 'Self-test (screen capture, encoder, local server)'
$smoke = Join-Path $env:TEMP 'remotedesk-smoke.json'
$p = Start-Process -FilePath $exe -ArgumentList @('--smoke-test', "`"$smoke`"") -Wait -PassThru
if (Test-Path $smoke) { Get-Content $smoke | Out-Host }
if ($p.ExitCode -ne 0) { Write-Warning "Self-test reported a problem (exit code $($p.ExitCode)); see the output above." }
else { Write-Host 'Self-test passed.' -ForegroundColor Green }

# ---------------------------------------------------------------- shortcut
Step 'Adding a Start menu shortcut'
$lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'RemoteDesk.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = $exe
$s.WorkingDirectory = $InstallDir
$s.Description = 'RemoteDesk Host'
$s.Save()

# ---------------------------------------------------------------- firewall + network profile
$profiles = Get-NetConnectionProfile -ErrorAction SilentlyContinue
if ($profiles | Where-Object { $_.NetworkCategory -eq 'Public' }) {
    Write-Warning ("Your current network is set to 'Public'. Windows blocks incoming connections there. " +
        "If this is your home Wi-Fi, open Settings > Network & internet > (your Wi-Fi) > Properties and choose 'Private network'.")
}
if (-not $SkipFirewall) {
    Step 'Allowing RemoteDesk through Windows Firewall on PRIVATE networks (needs administrator approval)'
    $cmd = "Remove-NetFirewallRule -DisplayName 'RemoteDesk Host' -ErrorAction SilentlyContinue; " +
           "New-NetFirewallRule -DisplayName 'RemoteDesk Host' -Direction Inbound -Program '$exe' -Action Allow -Profile Private | Out-Null"
    try {
        Start-Process powershell -Verb RunAs -Wait -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', $cmd)
        Write-Host 'Firewall rule added (private networks only).'
    } catch {
        Write-Warning 'Firewall rule skipped. When Windows asks whether RemoteDesk may communicate on private networks, click Allow.'
    }
}

# ---------------------------------------------------------------- start
Step 'Starting RemoteDesk'
Start-Process -FilePath $exe
Write-Host ''
Write-Host 'Done. RemoteDesk runs in the system tray (bottom-right). Open it, then on the iPhone:' -ForegroundColor Green
Write-Host '  1. Connect the iPhone to the same Wi-Fi as this PC.'
Write-Host '  2. Point the iPhone camera at the QR code in RemoteDesk and tap the link (opens Safari).'
Write-Host '  3. Tap Connect, compare the 6-digit code on both screens and click Accept on the PC.'
Write-Host '  4. In Safari: Share > Add to Home Screen, to open RemoteDesk like an app (full screen).'
