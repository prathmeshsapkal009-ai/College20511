# Start the complete Supabase Postgres stack, bound to this Windows computer.
param(
    [string]$Dataset = '',
    [string]$PrivateDir = (Join-Path $HOME 'sentinelx\private')
)
$ErrorActionPreference = 'Stop'
function Invoke-SentinelTool {
    param([string]$Program, [string[]]$Arguments)
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "SentinelX command failed ($Program)." }
}
$root = (Resolve-Path "$PSScriptRoot\..").Path
$python = "$root\.venv\Scripts\python.exe"
if (-not (Test-Path -LiteralPath $python)) { $python = 'python.exe' }
if (-not (Test-Path -LiteralPath "$PrivateDir\deploy.env")) {
    if (-not $Dataset) { throw 'On first start pass -Dataset followed by the payment CSV path.' }
    Invoke-SentinelTool $python @("$PSScriptRoot\setup.py", '--domain', 'localhost', '--dataset', $Dataset, '--private-dir', $PrivateDir)
}
$PrivateDir = (Resolve-Path -LiteralPath $PrivateDir).Path
if ((Get-Content -LiteralPath "$PrivateDir\deploy.env") -notcontains 'SENTINEL_DOMAIN=localhost') {
    throw 'Only use this launcher for a localhost configuration.'
}
Invoke-SentinelTool $python @("$PSScriptRoot\database.py", '--private-dir', $PrivateDir)
& "$PSScriptRoot\windows-localhost.ps1" -PrivateDir $PrivateDir
$env:SENTINEL_IMAGE = 'sentinelx-app:postgres'
Invoke-SentinelTool docker @('build', '-t', $env:SENTINEL_IMAGE, $root)
$compose = @('compose','-p','sentinelx-local','--env-file',"$PrivateDir\deploy.env",'-f',"$PSScriptRoot\compose.yaml")
if (Test-Path -LiteralPath "$PrivateDir\compose.local.yaml") {
    $compose += @('-f',"$PrivateDir\compose.local.yaml")
}
$compose += @('-f',"$PSScriptRoot\localhost.yaml")
Invoke-SentinelTool docker ($compose + @('up','-d','--wait','database'))
Invoke-SentinelTool docker ($compose + @('exec','-T','database','psql','-U','supabase_admin','-d','postgres','-v','ON_ERROR_STOP=1','-c','ALTER TABLE sentinelx.payments ADD COLUMN IF NOT EXISTS signals text'))
Invoke-SentinelTool docker ($compose + @('up','-d','--wait','--wait-timeout','240'))
Invoke-SentinelTool $python @("$PSScriptRoot\verify.py", '--private-dir', $PrivateDir)
Write-Output "Open https://localhost:18443/ as analyst. The password is in $PrivateDir\dashboard.password."
