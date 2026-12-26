# infrastructure/scripts/setup-local.ps1
# One-command local setup: verifies Docker, pulls/starts Supabase containers,
# applies all PostgreSQL migrations, syncs local keys into .env and apps/api/.env,
# and optionally builds/starts the API Docker container.

param(
    [switch]$StartApiContainer,
    [switch]$SkipDbReset
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
Set-Location $Root

Write-Host "=== 1. Checking Docker Engine ===" -ForegroundColor Cyan
$dockerVersion = docker info --format '{{.ServerVersion}}' 2>$null
if (-not $dockerVersion) {
    Write-Error "Docker Engine is not running. Please start Docker Desktop first and re-run this script."
    exit 1
}
Write-Host "Docker Engine ready: v$dockerVersion" -ForegroundColor Green

Write-Host "=== 2. Pulling & Starting Supabase Containers ===" -ForegroundColor Cyan
npx --no-install supabase start
if ($LASTEXITCODE -ne 0) {
    Write-Error "supabase start failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}

if (-not $SkipDbReset) {
    Write-Host "=== 3. Applying Database Migrations (supabase db reset) ===" -ForegroundColor Cyan
    npx --no-install supabase db reset --no-seed
    if ($LASTEXITCODE -ne 0) {
        Write-Warning "supabase db reset exited with $LASTEXITCODE — check migration logs above."
    }
}

Write-Host "=== 4. Syncing Local Supabase Keys to .env & apps/api/.env ===" -ForegroundColor Cyan
$prevPref = $ErrorActionPreference
$ErrorActionPreference = 'Continue'
$statusLines = npx --no-install supabase status -o env 2>$null
$ErrorActionPreference = $prevPref
$kv = @{}
foreach ($line in $statusLines) {
    if ($line -match '^([A-Z0-9_]+)="?(.*?)"?$') {
        $kv[$matches[1]] = $matches[2]
    }
}

$anonKey = $kv['ANON_KEY']
if (-not $anonKey) { $anonKey = $kv['PUBLISHABLE_KEY'] }
$secretKey = $kv['SERVICE_ROLE_KEY']
if (-not $secretKey) { $secretKey = $kv['SECRET_KEY'] }
$apiUrl = $kv['API_URL']
if (-not $apiUrl) { $apiUrl = 'http://127.0.0.1:55321' }
$dbUrl = $kv['DB_URL']

function Update-EnvFile([string]$filePath) {
    if (-not (Test-Path $filePath)) {
        Copy-Item (Join-Path $Root '.env.example') $filePath
    }
    $text = Get-Content $filePath -Raw
    $text = $text -replace '(?m)^#?\s*SUPABASE_URL=.*$', "SUPABASE_URL=$apiUrl"
    if ($anonKey) {
        $text = $text -replace '(?m)^#?\s*SUPABASE_ANON_KEY=.*$', "SUPABASE_ANON_KEY=$anonKey"
    }
    if ($secretKey) {
        $text = $text -replace '(?m)^#?\s*SUPABASE_SECRET_KEY=.*$', "SUPABASE_SECRET_KEY=$secretKey"
    }
    if ($dbUrl) {
        $text = $text -replace '(?m)^#?\s*DATABASE_URL=.*$', "DATABASE_URL=$dbUrl"
    }
    $text = $text -replace '(?m)^LOG_DB_ENABLED=.*$', 'LOG_DB_ENABLED=true'
    Set-Content -Path $filePath -Value $text -Encoding UTF8
    Write-Host "Updated $filePath" -ForegroundColor Green
}

Update-EnvFile (Join-Path $Root '.env')
Update-EnvFile (Join-Path $Root 'apps\api\.env')

if ($StartApiContainer) {
    Write-Host "=== 5. Pulling node:24-alpine & Building API Container ===" -ForegroundColor Cyan
    docker pull node:24-alpine
    docker compose up -d --build api
}

Write-Host "=== Local Setup Complete ===" -ForegroundColor Green
npx --no-install supabase status
