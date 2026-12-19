# infrastructure/scripts/generate-env.ps1
# Reads .env.example from the repository root, substitutes ${VAR} with
# environment variables, and writes a concrete .env file at the repository root.

$Root = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$templatePath = Join-Path $Root '.env.example'
$outPath = Join-Path $Root '.env'

if (-Not (Test-Path $templatePath)) {
    Write-Error "Template $templatePath not found"
    exit 1
}

# Load the whole template as a string
$content = Get-Content $templatePath -Raw

# Replace ${NAME} with the current process env var of that name
$content = $content -replace '\$\{([^}]+)\}', {
    $name = $matches[1]
    $value = [Environment]::GetEnvironmentVariable($name)
    if ([string]::IsNullOrEmpty($value)) {
        Write-Warning "Env var $name is not set – leaving placeholder"
        "\${$name}"      # keep placeholder so the dev sees what is missing
    }
    else {
        $value
    }
}

# Write the resulting .env (overwrites any existing file)
Set-Content -Path $outPath -Value $content -Encoding UTF8
Write-Host ".env generated at $outPath"