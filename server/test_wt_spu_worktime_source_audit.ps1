# WorkTime SPU WorkTime-source READ-ONLY audit: markers + real app.html harness (no DB).
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$appPath = Join-Path $root "app.html"
if (-not (Test-Path $appPath)) { $appPath = Join-Path $PSScriptRoot "..\app.html" }
$app = Get-Content -Raw -Encoding UTF8 $appPath

function Ok($cond, $msg) {
  if (-not $cond) { throw "FAIL: $msg" }
  Write-Host "OK $msg"
}

Ok ($app -match "function spuWtSourceAuditBuildReport") "audit build report"
Ok ($app -match "function spuWtSourceAuditRun") "audit run"
Ok ($app -match "function spuWtSourceAuditRenderPanelHtml") "audit panel"
Ok ($app -match "function spuWtSourceAuditFakeFromSource") "isolated fake"
Ok ($app -match "function spuWtSourceAuditIntegritySnapshot") "integrity snapshot"
Ok ($app -match "function spuWtSourceAuditSpecialReason") "special reason classifier"
Ok ($app -match "function spuWtSourceAuditFormulaWtSources") "formula wt scan"
Ok ($app -match "function spuWtSourceAuditTopLevelMetricSource") "top-level legacy"
Ok ($app.Contains('fix_candidates')) "fix candidates bucket"
Ok ($app.Contains('overall_na')) "overall_na summary key"
Ok ($app.Contains('overall_na')) "renamed overall-na key in report"
Ok ($app.Contains('reason_label')) "overall-na reason labels"
Ok ($app.Contains('spuWtSourceAuditRun()')) "audit button onclick"
Ok ($app.Contains('id="spuWtAuditWeek"')) "audit week input"
Ok ($app.Contains('function renderSpuSourceAuditTabHtml')) "audit tab renderer"
Ok ($app.Contains('source_audit')) "source_audit token present"
$indCtorIdx = $app.IndexOf('function renderSpuIndicatorsConstructorHtml')
Ok ($indCtorIdx -ge 0) "indicators constructor present"
$indCtorEnd = $app.IndexOf('function spuSourceShortLabel', $indCtorIdx)
if ($indCtorEnd -lt 0) { $indCtorEnd = $app.IndexOf('function renderSpuSourceAuditTabHtml', $indCtorIdx) }
if ($indCtorEnd -lt 0) { $indCtorEnd = [Math]::Min($app.Length, $indCtorIdx + 12000) }
$indCtorSlice = $app.Substring($indCtorIdx, $indCtorEnd - $indCtorIdx)
Ok ($indCtorSlice -notmatch 'spuWtSourceAuditRenderPanelHtml') "indicators tab has no audit panel"
$structIdx = $app.IndexOf('function renderSpuStructureHtml')
Ok ($structIdx -ge 0) "structure html present"
$structSlice = $app.Substring($structIdx, [Math]::Min(3500, $app.Length - $structIdx))
Ok ($structSlice.Contains('renderSpuSourceAuditTabHtml')) "structure routes to audit tab"
Ok ($structSlice.Contains('source_audit')) "4th tab source_audit in structure"
Ok ($structSlice.Contains('spuWtSourceAuditCanRun')) "audit tab gated by canRun"
$setTabIdx = $app.IndexOf('function setSpuStructureTab')
$setTabSlice = $app.Substring($setTabIdx, [Math]::Min(900, $app.Length - $setTabIdx))
Ok ($setTabSlice.Contains('source_audit')) "setSpuStructureTab allows source_audit"
Ok ($setTabSlice.Contains('spuWtSourceAuditCanRun')) "setSpuStructureTab guards audit rights"
Ok ($app.Contains('spuWtSourceAuditFakeFromSource')) "overall via isolated copy helper"
$buildIdx = $app.IndexOf('function spuWtSourceAuditBuildReport')
$runIdx = $app.IndexOf('function spuWtSourceAuditRun')
Ok ($buildIdx -ge 0) "build report index"
$buildSlice = $app.Substring($buildIdx, [Math]::Min(2500, $app.Length - $buildIdx))
$runSlice = $app.Substring($runIdx, [Math]::Min(800, $app.Length - $runIdx))
Ok ($buildSlice -notmatch 'wtPersistMgmtBranches|saveSpuOrgIndicator|saveApp\(') "audit build has no save"
Ok ($runSlice -notmatch 'wtPersistMgmtBranches|saveSpuOrgIndicator|saveApp\(') "audit run has no save"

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
$harness = Join-Path $PSScriptRoot "wt_spu_worktime_source_audit_harness.js"
Ok (Test-Path $harness) "harness file exists"
& $node $harness
if ($LASTEXITCODE -ne 0) { throw "FAIL: worktime source audit harness exit $LASTEXITCODE" }
Write-Host "OK worktime source audit harness"

Write-Host "test_wt_spu_worktime_source_audit: PASS"
