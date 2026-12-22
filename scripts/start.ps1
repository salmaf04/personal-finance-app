$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Set-Location $root

$logDir = Join-Path $env:LOCALAPPDATA 'PersonalFinance'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$log = Join-Path $logDir 'personal-finance.log'

if (Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) { exit }

$espera = 0
while ((Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue) -and $espera -lt 15) {
  Start-Sleep -Seconds 1
  $espera++
}

$pnpm = Get-Command pnpm -ErrorAction SilentlyContinue
if (-not $pnpm) {
  "=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') ERROR: pnpm no esta en PATH ===" | Out-File $log -Append
  exit 1
}

"=== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') arrancando ===" | Out-File $log -Append
& $pnpm.Source start *>> $log
