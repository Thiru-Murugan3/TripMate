# Nightly batch (the "TripMate-Catalogue-Geocode-Daily" scheduled task, or run it by hand).
# Gives exact positions to recommended-list places that have none (the Explore cards that had no location) using
# Geoapify and Nominatim (both OpenStreetMap-based), inside a temporary worktree cut from origin/development so the
# working copy is never touched. Publishes a PR into development and merges it once its checks pass.
# Disables its own scheduled task when there is nothing left to try.
$ErrorActionPreference = 'Stop'
$here    = Split-Path -Parent $MyInvocation.MyCommand.Path          # ...\backend\scripts\geocode
$backend = Split-Path -Parent (Split-Path -Parent $here)            # ...\backend
$repo    = Split-Path -Parent $backend
$state   = Join-Path $here 'state\map-catalogue.jsonl'
$logDir  = Join-Path $here 'logs'
$taskName = 'TripMate-Catalogue-Geocode-Daily'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir ("catalogue-{0}.log" -f (Get-Date -Format 'yyyy-MM-dd'))
function Write-Log([string]$m) { ("{0}  {1}" -f (Get-Date -Format 'HH:mm:ss'), $m) | Add-Content -Path $log -Encoding utf8 }

$wt = $null
try {
  $envFile = Join-Path $backend '.env'
  if (-not (Test-Path $envFile)) { throw "backend\.env not found" }
  $keyLine = Get-Content $envFile | Where-Object { $_ -match '^\s*DISCOVERY_GEOAPIFY_API_KEY\s*=' } | Select-Object -First 1
  if (-not $keyLine) { throw "DISCOVERY_GEOAPIFY_API_KEY is not set in backend\.env" }
  $env:GEOAPIFY_KEY = ($keyLine -replace '^\s*DISCOVERY_GEOAPIFY_API_KEY\s*=\s*', '').Trim().Trim('"')
  $node = (Get-Command node -ErrorAction Stop).Source
  $git  = (Get-Command git  -ErrorAction Stop).Source
  $gh   = (Get-Command gh   -ErrorAction Stop).Source

  Write-Log "start"
  & $git -C $repo fetch -q origin development
  $branch = 'data/catalogue-geocode-' + (Get-Date -Format 'yyyyMMdd')
  $wt = Join-Path ([IO.Path]::GetTempPath()) ('tripmate-cat-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
  & $git -C $repo worktree add -q -b $branch $wt origin/development
  if ($LASTEXITCODE -ne 0) { throw "could not create worktree" }
  $disc = Join-Path $wt 'backend\src\main\resources\discovery'
  $report = Join-Path $logDir ("catalogue-report-{0}.tsv" -f (Get-Date -Format 'yyyy-MM-dd'))

  # Geoapify free tier is 3000 requests a day; Nominatim is limited to one request a second.
  $out = & $node (Join-Path $here 'map-catalogue.mjs') $disc $state $report 2700 2500 --apply 2>&1 | Out-String
  $out.TrimEnd().Split("`n") | ForEach-Object { Write-Log $_.TrimEnd() }

  $rel = 'backend/src/main/resources/discovery'
  & $git -C $wt add "$rel/recommended-places.json" "$rel/instagram-places.json"
  & $git -C $wt diff --cached --quiet
  if ($LASTEXITCODE -eq 0) { Write-Log "nothing new to publish" }
  else {
    & $git -C $wt commit -q -m "chore(discovery): exact positions for recommended places that had none`n`nNightly batch (backend/scripts/geocode/map-catalogue.mjs): strict name match (same distinctive words and place type, one place only), inside the destination's area. Coordinates © OpenStreetMap contributors (ODbL).`n`nCo-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
    if ($LASTEXITCODE -ne 0) { throw "commit failed" }
    & $git -C $wt push -q -u origin $branch
    if ($LASTEXITCODE -ne 0) { throw "push failed" }
    $body = "Nightly batch: recommended-list places that had no coordinates now have exact positions found with Geoapify / Nominatim (OpenStreetMap data, ODbL). Strict matching: same distinctive words and place type, only one such place nearby, inside the destination's area.`n`nOnly the two recommended-places JSON files change.`n`n🤖 Generated with [Claude Code](https://claude.com/claude-code)"
    $url = & $gh pr create --repo (& $gh repo view --json nameWithOwner -q .nameWithOwner) --base development --head $branch --title 'Exact positions for recommended places that had none' --body $body
    Write-Log "publish: opened $url"
    Start-Sleep -Seconds 90
    & $gh pr checks $url --watch --interval 30 2>&1 | Out-Null
    if ($LASTEXITCODE -eq 0) {
      & $gh pr merge $url --merge 2>&1 | ForEach-Object { Write-Log ("publish: " + $_) }
      Write-Log "publish: merged into development (Render deploys from there)"
    } else { Write-Log "publish: checks did not pass - left the pull request open for review: $url" }
  }
  if ($out -match 'REMAINING\s+0\b') {
    Write-Log "nothing left to try - disabling scheduled task $taskName"
    Disable-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue | Out-Null
  }
  Write-Log "done"
} catch {
  Write-Log ("ERROR: " + $_.Exception.Message)
  exit 1
} finally {
  if ($wt) { & (Get-Command git).Source -C $repo worktree remove --force $wt 2>$null }
}
