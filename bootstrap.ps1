# DigiFlix self-host — step 1 of the deploy (Windows PowerShell version).
#
# Copies the operator's OWN v16.49 package (the folder he sent, unchanged) into
# this folder, so that "npx wrangler deploy" has the real site\ directory.
# Nothing is edited: this is a straight file copy.
#
# Usage (in PowerShell, inside this folder):
#   powershell -ExecutionPolicy Bypass -File .\bootstrap.ps1 -Source "C:\path\to\unzipped\package"

param(
  [Parameter(Mandatory = $true)][string]$Source
)

$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path

if (-not (Test-Path (Join-Path $Source "site\worker.mjs"))) {
  Write-Host "ERROR: $Source\site\worker.mjs not found." -ForegroundColor Red
  Write-Host "       Point -Source at the folder that contains site\ and README.md."
  exit 1
}

Write-Host "Source : $Source"
Write-Host "Target : $here"

foreach ($d in @("site", "dev", "test")) {
  New-Item -ItemType Directory -Force -Path (Join-Path $here $d) | Out-Null
  Copy-Item -Path (Join-Path $Source "$d\*") -Destination (Join-Path $here $d) -Recurse -Force
}
Copy-Item -Path (Join-Path $Source "README.md") -Destination (Join-Path $here "README-v16.49.md") -Force
Copy-Item -Path (Join-Path $Source "WHERE_THINGS_GO.txt") -Destination (Join-Path $here "WHERE_THINGS_GO.txt") -Force
if (Test-Path (Join-Path $Source "build.py")) {
  Copy-Item -Path (Join-Path $Source "build.py") -Destination (Join-Path $here "build.py") -Force
}

if (-not (Test-Path (Join-Path $here "site\v\v_cvdet.js"))) {
  Write-Host ""
  Write-Host "WARNING: site\v\v_cvdet.js is missing." -ForegroundColor Yellow
  Write-Host "  build.py generates it (esbuild) and it was not in the package."
  Write-Host "  index.html loads it; without it the chat-details view will not work."
  Write-Host "  Get it from the live site with:"
  Write-Host "    curl.exe -sSL 'https://digiflix.co.in/v/v_cvdet.js?v=16.37' -o site\v\v_cvdet.js"
}
if (-not (Test-Path (Join-Path $here "site\favicon.ico"))) {
  Write-Host "WARNING: site\favicon.ico is missing (cosmetic only)." -ForegroundColor Yellow
}

$n = (Get-ChildItem -Recurse -File (Join-Path $here "site")).Count
Write-Host ""
Write-Host "Copied. Files in site\: $n"
Write-Host "Next: npx wrangler login   then   npx wrangler deploy"
