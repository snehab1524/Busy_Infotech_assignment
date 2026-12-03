$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

$databaseUrl = [string](Get-Clipboard -Raw)
if ($databaseUrl -notmatch "^postgres(?:ql)?://") {
  $databaseUrl = Read-Host "Paste the full Render External Database URL"
}
$databaseUrl = $databaseUrl.Trim()
Clear-Host

if ($databaseUrl -notmatch "^postgres(?:ql)?://") {
  throw "The input is not a PostgreSQL URL. Copy the full External Database URL and retry."
}

$databaseHost = ([uri]$databaseUrl).Host
if (-not $databaseHost.EndsWith(".render.com")) {
  throw "The URL is not a Render external database URL."
}

$passwordSecure = Read-Host "Type a new seed password of at least 12 characters" -AsSecureString
if ($passwordSecure.Length -lt 12) {
  throw "The seed password must be at least 12 characters."
}
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($passwordSecure)
try {
  $seedPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
}

$env:DATABASE_URL = $databaseUrl
$env:RENDER_DATABASE_URL = $databaseUrl
$env:SEED_USER_PASSWORD = $seedPassword
$env:CONFIRM_DEMO_PASSWORD_RESET = "yes"

try {
  npm run db:seed
  if ($LASTEXITCODE -ne 0) {
    throw "Seeding failed; stop and inspect the error."
  }

  npm run db:reset-demo-passwords
  if ($LASTEXITCODE -ne 0) {
    throw "Password reset failed; inspect the error."
  }
} finally {
  Remove-Item Env:DATABASE_URL, Env:RENDER_DATABASE_URL, Env:SEED_USER_PASSWORD, Env:CONFIRM_DEMO_PASSWORD_RESET -ErrorAction SilentlyContinue
  $databaseUrl = $null
  $seedPassword = $null
}
