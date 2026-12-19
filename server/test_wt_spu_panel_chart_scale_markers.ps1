# Markers: SPU panel chart individual scale and panel sections.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$appPath = Join-Path $root "app.html"
$app = Get-Content -Raw -Encoding UTF8 $appPath

function Ok($cond, $msg) {
  if (-not $cond) { throw "FAIL: $msg" }
  Write-Host "OK $msg"
}

Ok ($app -match "function mgmtPanelClampScalePct") "scale pct clamp helper"
Ok ($app -match "scale_mode === `"individual`"") "individual scale mode"
Ok ($app -match "scale_pct") "scale_pct field"
Ok ($app -match ">Масштаб</button>") "scale button"
Ok ($app -match "Индивидуальный автоматический масштаб") "individual scale option"
Ok ($app -match "Стандартный масштаб") "standard scale option"
Ok ($app -match 'min="10" max="100" step="5"') "slider 10-100 step 5"
Ok ($app -match "function mgmtPanelScalePanelHtml") "collapsed scale panel"
Ok ($app -match "function yForSeries") "per-series y helper"
Ok ($app -match "\(innerH - 8\) \* \(pct / 100\)") "height share formula"
Ok ($app -match "const maxMain = maxOf\(useDual \? mainVals : mainVals.concat\(pctVals\)\)") "shared max still from all series"
Ok ($app -match "инд\. ") "legend individual mark"
Ok ($app -match "Пометка «инд.»") "chart scale note"
Ok ($app -match "mgmtPanelScaleOpenKey") "scale panel ui state"
Ok ($app -notmatch "panel_sections = \[\]") "ensureManagement does not create empty panel_sections"
Ok ($app -match "function mgmtPanelSectionDefs") "section defs"
Ok ($app -match "function mgmtPanelMaterializeSections") "materialize sections on user action"
Ok ($app -match "Управление разделами") "sections manager button"
Ok ($app -match "function mgmtPanelAddSection") "add section"
Ok ($app -match "function mgmtPanelRenameSection") "rename section"
Ok ($app -match "function mgmtPanelMoveSection") "move section"
Ok ($app -notmatch "function mgmtPanelDeleteSection") "section delete not implemented"
Ok ($app -match "const panels = mgmtPanelSectionDefs\(\);") "dashboard uses section defs"
Ok ($app -match 'if \(!spuId\) return "<span>—</span>";') "custom section owner dash"
Ok ($app -match "mgmtPanelResolveSectionId") "resolve section id"
Ok ($app -match '\.spu-chart svg \{ display: block; min-width: 640px; width: 100%; height: 210px; \}') "chart css size unchanged"
Ok ($app -match 'stroke-width="2.5"') "line width unchanged"
Ok ($app -match 'r="3.5"') "point radius unchanged"
Ok ($app -match "const barW = Math.max\(8, Math.min\(22") "bar width unchanged"

$normIdx = $app.IndexOf("function mgmtPanelNormalizeSeries(")
$normSlice = $app.Substring($normIdx, [Math]::Min(1400, $app.Length - $normIdx))
Ok ($normSlice -match 'raw\.scale_mode === "individual"') "normalize keeps individual only if present"
Ok ($normSlice -notmatch 'scale_mode: "standard"') "normalize does not write standard default"

$ensIdx = $app.IndexOf("function ensureManagement(")
$ensSlice = $app.Substring($ensIdx, [Math]::Min(2200, $app.Length - $ensIdx))
Ok ($ensSlice -notmatch "panel_sections") "ensureManagement does not touch panel_sections"

$nodeCandidates = @(
  (Get-Command node -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source),
  "$env:LOCALAPPDATA\Programs\cursor\resources\app\resources\helpers\node.exe",
  "$env:LOCALAPPDATA\Programs\Cursor\resources\app\resources\helpers\node.exe",
  "$env:ProgramFiles\nodejs\node.exe"
) | Where-Object { $_ -and (Test-Path $_) }
$node = if ($nodeCandidates) { $nodeCandidates[0] } else { $null }
Ok ($node -ne $null) "node available for harness"
$harness = Join-Path $PSScriptRoot "wt_spu_panel_chart_scale_harness.js"
Ok (Test-Path $harness) "panel chart scale harness file"
& $node $harness
if ($LASTEXITCODE -ne 0) { throw "FAIL: panel chart scale harness" }
Write-Host "OK harness wt_spu_panel_chart_scale_harness"
Write-Host "OK test_wt_spu_panel_chart_scale_markers"
