# Golosilka: installs VB-Audio Virtual Cable (free, by VB-Audio Software) from the official site.
# Runs elevated. Writes progress to -Log; the last line is "RESULT <code> ...".
# Exit codes: 0 ok, 2 download failed, 3 setup not found, 4 bad signature, 5 installed but no device yet, 1 other error.
# -TrustPublisher (CI only): trust VB-Audio's driver certificate so the Windows driver prompt does not block an unattended run.
param(
  [string]$Log = (Join-Path $env:TEMP 'golosilka-cable.log'),
  [switch]$TrustPublisher
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
function Say([string]$m) { "$(Get-Date -Format s) $m" | Out-File -FilePath $Log -Append -Encoding utf8 }
function Finish([int]$code, [string]$what) { Say "RESULT $what"; exit $code }

try {
  [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
  $dir = Join-Path $env:TEMP 'golosilka-vbcable'
  Remove-Item $dir -Recurse -Force -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Path $dir | Out-Null
  $zip = Join-Path $dir 'vbcable.zip'

  $urls = @(
    'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack45.zip',
    'https://download.vb-audio.com/Download_CABLE/VBCABLE_Driver_Pack43.zip'
  )
  $got = $false
  foreach ($u in $urls) {
    try {
      Say "download $u"
      Invoke-WebRequest -Uri $u -OutFile $zip -UseBasicParsing -TimeoutSec 120
      if ((Get-Item $zip).Length -gt 100000) { $got = $true; break }
      Say 'file too small'
    } catch { Say "download failed: $($_.Exception.Message)" }
  }
  if (-not $got) { Finish 2 'download-failed' }

  Expand-Archive -LiteralPath $zip -DestinationPath (Join-Path $dir 'x') -Force
  $setup = Get-ChildItem (Join-Path $dir 'x') -Recurse -Filter 'VBCABLE_Setup_x64.exe' | Select-Object -First 1
  if (-not $setup) { Finish 3 'no-setup' }

  # Only run a setup that VB-Audio really signed: it runs with administrator rights.
  $sig = Get-AuthenticodeSignature -FilePath $setup.FullName
  $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
  Say "signature: $($sig.Status) $subject"
  if ($sig.Status -ne 'Valid' -or $subject -notmatch 'Burel|VB-Audio') { Finish 4 'bad-signature' }

  if ($TrustPublisher) {
    $cat = Get-ChildItem (Join-Path $dir 'x') -Recurse -Filter '*.cat' | Select-Object -First 1
    $cert = (Get-AuthenticodeSignature -FilePath $cat.FullName).SignerCertificate
    $cer = Join-Path $dir 'vbaudio.cer'
    [IO.File]::WriteAllBytes($cer, $cert.Export('Cert'))
    Import-Certificate -FilePath $cer -CertStoreLocation Cert:\LocalMachine\TrustedPublisher | Out-Null
    Say 'publisher trusted (unattended run)'
  }

  Say "run $($setup.FullName) -i -h"
  $p = Start-Process -FilePath $setup.FullName -ArgumentList '-i', '-h' -WorkingDirectory $setup.DirectoryName -PassThru -Wait
  Say "setup exit code $($p.ExitCode)"

  for ($i = 0; $i -lt 15; $i++) {
    $dev = Get-CimInstance Win32_SoundDevice | Where-Object { $_.Name -match 'VB-Audio|CABLE' }
    if ($dev) { Finish 0 ("ok " + (($dev | ForEach-Object Name) -join ', ')) }
    Start-Sleep -Seconds 1
  }
  Finish 5 'installed-no-device'
} catch {
  Say "error: $($_.Exception.Message)"
  Finish 1 'error'
}
