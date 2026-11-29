# WorkTime SPU unified save contract: markers + real app.html harness (no DB).
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$appPath = Join-Path $root "app.html"
if (-not (Test-Path $appPath)) { $appPath = Join-Path $PSScriptRoot "..\app.html" }
$app = Get-Content -Raw -Encoding UTF8 $appPath

function Ok($cond, $msg) {
  if (-not $cond) { throw "FAIL: $msg" }
  Write-Host "OK $msg"
}

Ok ($app -match "function spuIndIntentExpectedAtFrom") "intent expected helper"
Ok ($app -match "function spuIndVersionsByIdFingerprint") "versions-by-id fingerprint"
Ok ($app -match "function spuIndPropagatePlanFieldsToLater") "plan fields propagate"
Ok ($app -match "function spuIndVerifyVersionedSidesCommitted") "versioned sides verify"
Ok ($app -match "function spuIndCommitWorktimeVersionedSave") "worktime save core"
Ok ($app -match "function spuIndFormatVersionCommitConfirm") "confirm formatter"
Ok ($app -match "function spuIndUntilNextWeekEndNote") "until_next week-end note"
Ok ($app -match "laterAction") "laterAction in verify/save"
Ok ($app -match "beforeVersionsById") "beforeVersionsById in verify spec"
Ok ($app -match "spuIndPropagatePlanFieldsToLater") "plan propagate wired"
Ok ($app -match "spuIndPropagateWorktimeSourcesToLater") "worktime source propagate kept"
Ok ($app -match "asOfCheck") "until_next uses fromIso asOfCheck"

$wtCoreIdx = $app.IndexOf("function spuIndCommitWorktimeVersionedSave(")
Ok ($wtCoreIdx -gt 0) "worktime versioned save core function"
$wtCoreSlice = $app.Substring($wtCoreIdx, [Math]::Min(9000, $app.Length - $wtCoreIdx))
Ok ($wtCoreSlice -match "spuIndPropagateWorktimeSourcesToLater") "worktime always propagates sources"
Ok ($wtCoreSlice -notmatch "spuIndAskLaterVersionsAction") "worktime sources UX without later-action dialog"
Ok ($wtCoreSlice -match "spuIndPropagatePlanFieldsToLater") "worktime plan full propagate"
Ok ($wtCoreSlice -match "spuIndIntentExpectedAtFrom") "worktime intent expected"
Ok ($wtCoreSlice -match "always_propagate") "worktime confirm laterAction always_propagate"
$wtCallIdx = $app.IndexOf("spuIndCommitWorktimeVersionedSave(it,")
Ok ($wtCallIdx -gt 0) "saveSpuOrgIndicator calls worktime core"

$manIdx = $app.IndexOf('if (kind === "manual" || kind === "one_c")')
Ok ($manIdx -gt 0) "manual/one_c branch"
$manEnd = $app.IndexOf('const formulaFieldRollback = (kind === "calculated"', $manIdx)
if ($manEnd -lt 0) { $manEnd = [Math]::Min($app.Length, $manIdx + 20000) }
$manSlice = $app.Substring($manIdx, $manEnd - $manIdx)
Ok ($manSlice -match "spuIndAskLaterVersionsAction") "manual/one_c asks later-action"
Ok ($manSlice -match "spuIndPropagatePlanFieldsToLater") "manual/one_c plan propagate when consented"
Ok ($manSlice -match "laterActionMan === `"propagate`"") "manual propagate only if consented"

$nodeCandidates = @(
  (Join-Path $env:LOCALAPPDATA "Programs\cursor\resources\app\resources\helpers\node.exe"),
  "node"
)
$node = $null
foreach ($c in $nodeCandidates) {
  if ($c -eq "node") { $node = "node"; break }
  if (Test-Path $c) { $node = $c; break }
}
Ok ($node -ne $null) "node available"
$harness = Join-Path $PSScriptRoot "wt_spu_unified_save_contract_harness.js"
Ok (Test-Path $harness) "harness file exists"
& $node $harness
if ($LASTEXITCODE -ne 0) { throw "FAIL: unified save harness exit $LASTEXITCODE" }
Write-Host "OK unified save real-functions harness"

Write-Host "test_wt_spu_unified_save_contract: PASS"
