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

# Commit only the finished data file on a fresh branch cut from origin/development, in a temporary worktree so the
# working copy (and any unfinished work in it) is never touched; push it, open a PR into development (Render deploys
# from there) and ask GitHub to merge it as soon as its checks pass.
function Publish-Results {
  $repo = Split-Path -Parent $backend
  $git = (Get-Command git -ErrorAction Stop).Source
  $gh  = (Get-Command gh  -ErrorAction Stop).Source
  $rel = 'backend/src/main/resources/discovery/district-favourites-geo.tsv'
  $branch = 'data/geocode-' + (Get-Date -Format 'yyyyMMdd')
  $wt = Join-Path ([IO.Path]::GetTempPath()) ('tripmate-geo-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  & $git -C $repo fetch -q origin development
  & $git -C $repo worktree add -q -b $branch $wt origin/development
  if ($LASTEXITCODE -ne 0) { throw "could not create worktree" }
  try {
    Copy-Item $geo (Join-Path $wt $rel) -Force
    & $git -C $wt add $rel
    & $git -C $wt diff --cached --quiet
    if ($LASTEXITCODE -eq 0) { Write-Log "publish: data file identical to development, nothing to commit"; return }
    & $git -C $wt commit -q -m "chore(discovery): upgrade approximate map pins with exact Geoapify positions`n`nFinal batch of the daily geocoding run (backend/scripts/geocode).`n`nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
    if ($LASTEXITCODE -ne 0) { throw "commit failed" }
    & $git -C $wt push -q -u origin $branch
    if ($LASTEXITCODE -ne 0) { throw "push failed" }
    $body = "Final batch of the daily geocoding run: approximate map pins upgraded to exact positions found with Geoapify (OpenStreetMap data, ODbL).`n`nOnly district-favourites-geo.tsv changes.`n`n🤖 Generated with [Claude Code](https://claude.com/claude-code)"
    $url = & $gh pr create --repo (& $gh repo view --json nameWithOwner -q .nameWithOwner) --base development --head $branch --title 'Upgrade approximate map pins with exact positions' --body $body
    Write-Log "publish: opened $url"
    # Auto-merge is not enabled on this repository, so wait for the checks here and merge only if they all pass.
    Write-Log "publish: waiting for checks"
    Start-Sleep -Seconds 90   # let GitHub register the checks before watching them
    & $gh pr checks $url --watch --interval 30 2>&1 | Out-Null
    $checksOk = ($LASTEXITCODE -eq 0)
    if ($checksOk) {
      & $gh pr merge $url --merge 2>&1 | ForEach-Object { Write-Log ("publish: " + $_) }
      Write-Log "publish: merged into development (Render deploys from there)"
    } else {
      Write-Log "publish: checks did not pass - left the pull request open for review: $url"
    }
  } finally {
    & $git -C $repo worktree remove --force $wt 2>$null
  }
}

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

  # Every day: publish whatever this run changed (a PR into development, merged automatically once checks pass).
  try { Publish-Results } catch { Write-Log ("publish failed (the data file is still updated locally): " + $_.Exception.Message) }
  if ($out -match 'REMAINING\s+0\b') {
    Write-Log "nothing left to try - disabling scheduled task $taskName"
    Disable-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue | Out-Null
  }
  Write-Log "done"
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
}
