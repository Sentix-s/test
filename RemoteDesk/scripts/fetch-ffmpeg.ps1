<#
.SYNOPSIS
  Downloads the FFmpeg 6.1.1 shared DLLs that RemoteDesk Host uses for H.264 encoding
  (h264_nvenc / h264_qsv / h264_amf / h264_mf hardware encoders, libx264 software fallback).

.DESCRIPTION
  RemoteDesk binds FFmpeg 6.1 (avcodec-60.dll) through FFmpeg.AutoGen 6.1. The archive is the
  gyan.dev "full_build-shared" release mirrored on GitHub; its SHA-256 is pinned below, so a
  modified download is rejected. The DLLs are placed in
  WindowsHost\RemoteDesk.Host.Windows\ffmpeg and copied next to RemoteDesk.Host.exe on build.

  License: this FFmpeg build is GPLv3 (it includes libx264). See ffmpeg\LICENSE.txt.
#>
[CmdletBinding()]
param(
    [string]$Destination = (Join-Path $PSScriptRoot '..\WindowsHost\RemoteDesk.Host.Windows\ffmpeg'),
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$Url    = 'https://github.com/GyanD/codexffmpeg/releases/download/6.1.1/ffmpeg-6.1.1-full_build-shared.zip'
$Sha256 = '50032b867c3ce74d682d2e9321e9d2a4b8bed37a09cba41b3980015658ffd498'

$Destination = [System.IO.Path]::GetFullPath($Destination)
if ((Test-Path (Join-Path $Destination 'avcodec-60.dll')) -and -not $Force) {
    Write-Host "FFmpeg already present in $Destination (use -Force to re-download)."
    return
}

$tmp = Join-Path ([System.IO.Path]::GetTempPath()) ("remotedesk-ffmpeg-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $zip = Join-Path $tmp 'ffmpeg.zip'
    Write-Host "Downloading $Url ..."
    Invoke-WebRequest -Uri $Url -OutFile $zip -UseBasicParsing

    $actual = (Get-FileHash -Algorithm SHA256 $zip).Hash.ToLowerInvariant()
    if ($actual -ne $Sha256) { throw "SHA-256 mismatch: expected $Sha256, got $actual" }
    Write-Host 'Checksum OK.'

    Expand-Archive -Path $zip -DestinationPath $tmp
    $root = Get-ChildItem $tmp -Directory | Where-Object Name -like 'ffmpeg-*' | Select-Object -First 1
    New-Item -ItemType Directory -Force -Path $Destination | Out-Null
    Copy-Item (Join-Path $root.FullName 'bin\*.dll') $Destination -Force
    Copy-Item (Join-Path $root.FullName 'LICENSE') (Join-Path $Destination 'LICENSE.txt') -Force
    Write-Host "FFmpeg DLLs installed to $Destination"
    Get-ChildItem $Destination -Filter *.dll | ForEach-Object { Write-Host "  $($_.Name)" }
}
finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
