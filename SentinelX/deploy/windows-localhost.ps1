# Generate a dedicated server certificate for this Windows account's localhost instance.
param([string]$PrivateDir = (Join-Path $HOME 'sentinelx\private'))
$ErrorActionPreference = 'Stop'
$PrivateDir = (Resolve-Path -LiteralPath $PrivateDir).Path
if (-not ((Get-Content -LiteralPath "$PrivateDir\deploy.env") -contains 'SENTINEL_DOMAIN=localhost')) {
    throw 'Run setup.py with --domain localhost first.'
}
$ssl = Get-Command openssl.exe -ErrorAction SilentlyContinue
$openssl = if ($ssl) { $ssl.Source } else { "$env:ProgramFiles\Git\usr\bin\openssl.exe" }
if (-not (Test-Path -LiteralPath $openssl)) { throw 'Install Git for Windows or OpenSSL first.' }
$dir = Join-Path $PrivateDir 'tls'
$cert = Join-Path $dir 'localhost.crt'
$key = Join-Path $dir 'localhost.key'
if (-not (Test-Path -LiteralPath $dir)) {
    [void][IO.Directory]::CreateDirectory($dir)
    $sid = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    icacls.exe $dir /inheritance:r /grant:r "*${sid}:(OI)(CI)F" '*S-1-5-18:(OI)(CI)F' | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not limit access to the TLS folder.' }
    $cfg = Join-Path $dir 'localhost.cnf'
    @'
[req]
prompt=no
distinguished_name=dn
x509_extensions=server
[dn]
CN=localhost
O=SentinelX Local
[server]
basicConstraints=critical,CA:FALSE
keyUsage=critical,digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=DNS:localhost
'@ | Set-Content -LiteralPath $cfg -Encoding ascii
    & $openssl req -x509 -config $cfg -newkey rsa:2048 -sha256 -nodes -days 365 -keyout $key -out $cert
    if ($LASTEXITCODE -ne 0) { throw 'Could not generate localhost certificate.' }
}
if (-not (Test-Path -LiteralPath $key)) { throw 'Missing localhost private key.' }
$leaf = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new($cert)
$san = $leaf.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }
$basic = $leaf.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.19' }
if ($leaf.Subject -ne $leaf.Issuer -or $leaf.NotAfter -le (Get-Date) -or !$basic -or $basic.CertificateAuthority -or
    [BitConverter]::ToString($san.RawData) -ne '30-0B-82-09-6C-6F-63-61-6C-68-6F-73-74') {
    throw 'Expected an unexpired, self-signed server certificate only for localhost.'
}
Write-Output "SentinelX localhost certificate $($leaf.Thumbprint), expires $($leaf.NotAfter)"
if (-not (Test-Path "Cert:\CurrentUser\Root\$($leaf.Thumbprint)")) {
    Import-Certificate -FilePath $cert -CertStoreLocation Cert:\CurrentUser\Root | Out-Null
}
if (-not (Test-Path "Cert:\CurrentUser\Root\$($leaf.Thumbprint)")) { throw 'Certificate was not trusted.' }
Write-Output 'The current Windows user trusts this localhost certificate.'
