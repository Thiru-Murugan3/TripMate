# Daily geocoding batch (started by the "TripMate-Geocode-Daily" scheduled task, or run it by hand).
# Upgrades approximate map pins in district-favourites-geo.tsv using the Geoapify key from backend\.env,
# stays inside the free daily quota, and disables its own scheduled task when nothing is left to try.
$ErrorActionPreference = 'Stop'
$here    = Split-Path -Parent $MyInvocation.MyCommand.Path          # ...\backend\scripts\geocode
$backend = Split-Path -Parent (Split-Path -Parent $here)            # ...\backend
$geo     = Join-Path $backend 'src\main\resources\discovery\district-favourites-geo.tsv'
$logDir  = Join-Path $here 'logs'
$state   = Join-Path $here 'state\refine-geoapify.jsonl'
$taskName = 'TripMate-Geocode-Daily'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("daily-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))

function Write-Log([string]$m) { ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) | Add-Content -Path $log -Encoding utf8 }

try {
  $envFile = Join-Path $backend '.env'
  if (-not (Test-Path $envFile)) { throw "backend\.env not found" }
  $keyLine = Get-Content $envFile | Where-Object { $_ -match '^\s*DISCOVERY_GEOAPIFY_API_KEY\s*=' } | Select-Object -First 1
  if (-not $keyLine) { throw "DISCOVERY_GEOAPIFY_API_KEY is not set in backend\.env" }
  $env:GEOAPIFY_KEY = ($keyLine -replace '^\s*DISCOVERY_GEOAPIFY_API_KEY\s*=\s*', '').Trim().Trim('"')

  $node = (Get-Command node -ErrorAction Stop).Source
  # Keep a one-off copy of the geo file from before the first run, so any batch can be undone.
  $backup = Join-Path $here 'state\district-favourites-geo.before-daily.tsv'
  if (-not (Test-Path $backup)) { New-Item -ItemType Directory -Force -Path (Split-Path $backup) | Out-Null; Copy-Item $geo $backup }

  Write-Log "start"
  $out = & $node (Join-Path $here 'refine-geoapify.mjs') $geo $state 2700 2>&1 | Out-String
  $out.TrimEnd().Split("`n") | ForEach-Object { Write-Log $_.TrimEnd() }

  if ($out -match 'REMAINING\s+0\b') {
    Write-Log "nothing left to try - disabling scheduled task $taskName"
    Disable-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue | Out-Null
  }
  Write-Log "done"
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
}
