/**
 * READ-ONLY аудит источников СПУ × WorkTime (полнота + корзины): реальные функции app.html.
 * Без БД / без записи payload.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const APP = fs.readFileSync(path.join(ROOT, "app.html"), "utf8").replace(/\r\n/g, "\n");

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

function extractFn(src, name) {
  const m = new RegExp("^function " + name + "\\(", "m").exec(src);
  if (!m) throw new Error("function not found: " + name);
  let i = m.index;
  while (i < src.length && src[i] !== "{") i += 1;
  if (src[i] !== "{") throw new Error("function body not found: " + name);
  let depth = 0;
  for (; i < src.length; i += 1) {
    const ch = src[i];
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return src.slice(m.index, i + 1);
    }
  }
  throw new Error("function end not found: " + name);
}

const REAL_FNS = [
  "spuWtSourceAuditCanRun",
  "spuWtSourceAuditDefaultWeekIso",
  "spuWtSourceAuditIsLegacyMode",
  "spuWtSourceAuditModeLabel",
  "spuWtSourceAuditFormatNum",
  "spuWtSourceAuditProposedFromIso",
  "spuWtSourceAuditCanonicalMid",
  "spuWtSourceAuditSpecialReason",
  "spuWtSourceAuditSpecialLabel",
  "spuWtSourceAuditTopLevelMetricSource",
  "spuWtSourceAuditDescribePrimaryType",
  "spuWtSourceAuditFormulaWtSources",
  "spuWtSourceAuditIntegritySnapshot",
  "spuWtSourceAuditFakeFromSource",
  "spuWtSourceAuditFactWindow",
  "spuWtSourceAuditDays",
  "spuWtSourceAuditReadFact",
  "spuWtSourceAuditVersionsToCheck",
  "spuWtSourceAuditBuildReport",
  "spuVersionAt",
  "spuVersionLabel",
  "spuIsoDateOk",
  "spuVersionCoversDay",
  "spuConfigRecordFromVersion",
  "spuNewSourceRow",
  "mgmtSourceAsIndicator"
];

const prelude = `
var appData = { management: { indicators: [], plans: {}, period_plans: [], manualFacts: {} } };
var spuWtSourceAuditWeekIso = "";
var spuWtSourceAuditReport = null;
var mgmtAnchorIso = "2026-11-19";
var STORE_METRIC_INVENTORY_RESULT = "store_metric_inventory_result";
var WAREHOUSE_METRIC_INVENTORY_RESULT = "warehouse_metric_inventory_result";
var FINREC_METRIC_OPT_TOTAL = "finrec_metric_opt_total";
var FINREC_METRIC_RETAIL_WAREHOUSE_TOTAL = "finrec_metric_retail_warehouse_total";
var __factCalls = [];
var __metricMap = {};
var __overallByMid = {};
var __legacyByMid = {};
var __builtinIds = {
  metric_sales: true,
  metric_checks: true,
  store_metric_visitors: true,
  store_metric_inventory_result: true,
  warehouse_metric_inventory_result: true,
  finrec_metric_opt_total: true
};

function canEditSpuStructure() { return true; }
function canEditMgmtIndicators() { return true; }
function toast() {}
function escapeHtml(s) { return String(s == null ? "" : s); }
function escapeAttribute(s) { return String(s == null ? "" : s); }
function todayIsoDate() { return "2026-11-29"; }
function spuOrgNowIso() { return "2026-11-29T12:00:00.000Z"; }
function spuIndDefaultEffectiveFromIso() { return "2026-11-19"; }
function mgmtPeriodRange() { return { from: "2026-11-19", to: "2026-11-25", kind: "week" }; }
function mgmtSpuReportingWeek(iso) {
  return { start_date: "2026-11-19", end_date: "2026-11-25", period_key: "week:2026-11-19" };
}
function mgmtSpuWeekStartDayFor(it) {
  return (it && Number(it.reporting_week_start_day) === 3) ? 3 : 4;
}
function mgmtSpuWeekStartLabel(day) {
  return Number(day) === 3 ? "Среда–вторник" : "Четверг–среда";
}
function mgmtPad(n) { return (n < 10 ? "0" : "") + n; }
function mgmtParseIso(iso) {
  const p = String(iso || "").split("-").map(Number);
  return new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
}
function mgmtIsoFromDate(d) {
  return d.getFullYear() + "-" + mgmtPad(d.getMonth() + 1) + "-" + mgmtPad(d.getDate());
}
function mgmtFmtRu(iso) {
  const p = String(iso || "").split("-");
  if (p.length !== 3) return String(iso || "");
  return p[2] + "." + p[1] + "." + p[0];
}
function mgmtSpuReportingWeekWithStartDay(startDay, iso) {
  const d = mgmtParseIso(iso || "2026-11-19");
  const offset = (d.getDay() - Number(startDay) + 7) % 7;
  const from = new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 6);
  return { start_date: mgmtIsoFromDate(from), end_date: mgmtIsoFromDate(to) };
}
function mgmtIndicatorFactWindow(it, anchorIso) {
  const day = mgmtSpuWeekStartDayFor(it);
  const w = mgmtSpuReportingWeekWithStartDay(day, anchorIso || "2026-11-19");
  return {
    start_date: w.start_date,
    end_date: w.end_date,
    week_start_day: day,
    label: mgmtSpuWeekStartLabel(day),
    rangeRu: mgmtFmtRu(w.start_date) + "–" + mgmtFmtRu(w.end_date)
  };
}
function mgmtDaysBetweenIso(startIso, endIso) {
  const out = [];
  const cur = mgmtParseIso(startIso);
  const end = mgmtParseIso(endIso);
  while (cur <= end) {
    out.push({ iso: mgmtIsoFromDate(cur), month: cur.getFullYear() + "-" + mgmtPad(cur.getMonth() + 1), day: cur.getDate() });
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}
function spuManagedIndicators() {
  return (appData.management.indicators || []).filter(function (x) { return x && x.indicator_id && !x.is_deleted; });
}
function spuIndicatorIsLive(it) { return !!(it && !it.is_deleted && it.is_active !== false); }
function spuIndicatorDisplayNodesLabel(it) { return String((it && it.department_id) || "—"); }
function spuNormalizeSources(it) { return ((it && it.sources) || []).slice(); }
function nextPrefixedId(prefix, used) {
  let n = 1;
  const set = {};
  (used || []).forEach(function (x) { set[String(x || "")] = true; });
  while (set[prefix + "_" + n]) n += 1;
  return prefix + "_" + n;
}
function canonicalMetricId(id) { return String(id || ""); }
function shopMetricCatalogById(id) {
  return __metricMap[String(id || "")] || null;
}
function metricTerritoryCategory(item) {
  return (item && item.territory_category) || "";
}
function metricRollupEnabled(item) {
  return !!(item && item.rollup_pilot);
}
function spuIndicatorKind(it) {
  if (!it) return "automatic";
  if (it.indicator_kind) return it.indicator_kind;
  if (it.source_type === "manual") return "manual";
  if (it.source_type === "calculated" || (Array.isArray(it.sources) && it.sources.length > 1)) return "calculated";
  if (it.source_type === "worktime_metric" || it.source_type === "timesheet" || it.source_type === "staff_directory"
    || it.source_type === "sales_plan" || it.source_type === "kpi") return "worktime";
  return "automatic";
}
function spuIndicatorUiKind(it) {
  const k = spuIndicatorKind(it);
  if (k === "manual") return "manual";
  if (k === "calculated") return "calculated";
  if (k === "one_c") return "one_c";
  return "worktime";
}
function mgmtShopBuiltinUsesOverallCompat(mid, srcResult) {
  const id = String(mid || "");
  if (!__builtinIds[id]) return false;
  const r = String(srcResult || "department_total");
  if (r === "metric_overall") return true;
  if (r === "group_total") return false;
  return r === "department_total" || r === "metric_total" || r === "" || r === "fact";
}
function mgmtMetricFact(deptCode, metricId, subId, days, indicator) {
  __factCalls.push({
    dept: deptCode,
    mid: metricId,
    mode: indicator && indicator.source_result,
    tab: indicator && indicator.source_work_tab_id
  });
  const mid = String(metricId || "");
  const mode = String((indicator && indicator.source_result) || "department_total");
  if (mode === "metric_overall" || (mgmtShopBuiltinUsesOverallCompat(mid, mode) && mode !== "group_total")) {
    if (!Object.prototype.hasOwnProperty.call(__overallByMid, mid)) return null;
    return __overallByMid[mid];
  }
  if (!Object.prototype.hasOwnProperty.call(__legacyByMid, mid)) return null;
  return __legacyByMid[mid];
}
`;

let code = prelude;
REAL_FNS.forEach(function (n) { code += extractFn(APP, n) + "\n"; });

const ctx = vm.createContext({
  console: console,
  JSON: JSON,
  Math: Math,
  Date: Date,
  Number: Number,
  String: String,
  Object: Object,
  Array: Array,
  Error: Error,
  RegExp: RegExp,
  parseInt: parseInt,
  isFinite: isFinite
});
vm.runInContext(code, ctx, { filename: "wt_spu_worktime_source_audit_harness.vm.js" });

function resetFacts() {
  vm.runInContext(`
    __factCalls = [];
    __metricMap = {
      m_opt_a: { id: "m_opt_a", name: "Сумма собранных заявок", department_id: "warehouse" },
      m_opt_b: { id: "m_opt_b", name: "Переданные клиенту", department_id: "warehouse" },
      m_recv: { id: "m_recv", name: "Количество принятого товара", department_id: "warehouse" },
      metric_checks: { id: "metric_checks", name: "Количество чеков", department_id: "shop" },
      store_metric_visitors: { id: "store_metric_visitors", name: "Количество покупателей", department_id: "shop" },
      store_metric_inventory_result: { id: "store_metric_inventory_result", name: "Инвентаризация магазина", department_id: "shop" },
      m_deliv: { id: "m_deliv", name: "Количество доставок", department_id: "drivers", territory_category: "drivers" },
      m_group: { id: "m_group", name: "Групповая метрика", department_id: "warehouse" },
      m_roll: { id: "m_roll", name: "Rollup pilot", department_id: "warehouse", rollup_pilot: true }
    };
    __overallByMid = {
      m_opt_a: 1000, m_opt_b: 2000, m_recv: 50,
      metric_checks: 80, store_metric_visitors: 120,
      store_metric_inventory_result: 5,
      m_deliv: null, m_group: 500, m_roll: 9
    };
    __legacyByMid = {
      m_opt_a: 400, m_opt_b: 2000, m_recv: 20,
      metric_checks: 80, store_metric_visitors: 120,
      store_metric_inventory_result: 5,
      m_deliv: 0, m_group: 120, m_roll: 9
    };
    appData.management = { indicators: [], plans: { keep: 1 }, period_plans: [{ id: "pp1" }], manualFacts: { x: 1 } };
    spuWtSourceAuditWeekIso = "2026-11-19";
    spuWtSourceAuditReport = null;
  `, ctx);
}

function addInd(it) {
  vm.runInContext("appData.management.indicators.push(" + JSON.stringify(it) + ");", ctx);
}

function snap() {
  return vm.runInContext("spuWtSourceAuditIntegritySnapshot()", ctx);
}

function build() {
  return vm.runInContext('spuWtSourceAuditBuildReport("2026-11-19")', ctx);
}

function ver(id, from, to, sources) {
  return {
    version_id: id,
    effective_from: from,
    effective_to: to || "",
    sources: sources
  };
}

function wtSrc(id, mid, mode, tab) {
  return {
    source_id: id,
    source_type: "worktime_metric",
    source_metric_id: mid,
    source_result: mode,
    source_work_tab_id: tab || ""
  };
}

/* ---------- classification helpers ---------- */
resetFacts();
assert(vm.runInContext("spuWtSourceAuditProposedFromIso()", ctx) === "2026-11-19", "proposed from");
assert(vm.runInContext("spuWtSourceAuditSpecialReason({source_type:'staff_directory'},'','',null)", ctx) === "staff_directory", "staff");
assert(vm.runInContext("spuWtSourceAuditSpecialReason({source_type:'worktime_metric'},'m_deliv','department_total',__metricMap.m_deliv)", ctx) === "drivers_trips", "drivers");
assert(vm.runInContext("spuWtSourceAuditSpecialReason({source_type:'worktime_metric'},'store_metric_inventory_result','department_total',__metricMap.store_metric_inventory_result)", ctx) === "inventory", "inventory");
assert(vm.runInContext("spuWtSourceAuditSpecialReason({source_type:'worktime_metric'},'m_opt_a','department_total',__metricMap.m_opt_a)", ctx) === "", "ordinary");

/* ---------- full matrix: 42-like mix without double count ---------- */
resetFacts();
addInd({
  indicator_id: "mind_065", name: "Сумма собранных заявок от клиентов торговыми ОПТ",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_opt_a", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "m_opt_a", "department_total")])]
});
addInd({
  indicator_id: "mind_067", name: "Сумма обработанных заявок от торговых ОПТ",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_opt_b", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "m_opt_b", "department_total")])]
});
addInd({
  indicator_id: "mind_018", name: "Количество чеков Розница",
  department_id: "shop", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "metric_checks", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "metric_checks", "department_total")])]
});
addInd({
  indicator_id: "mind_020", name: "Количество покупателей Розница",
  department_id: "shop", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "store_metric_visitors", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "store_metric_visitors", "department_total")])]
});
addInd({
  indicator_id: "mind_025", name: "Количество принятого товара",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_recv", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "m_recv", "department_total")])]
});
addInd({
  indicator_id: "mind_032", name: "Количество доставок",
  department_id: "drivers", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_deliv", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "m_deliv", "department_total")])]
});
addInd({
  indicator_id: "mind_026", name: "Инвентаризация",
  department_id: "shop", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "store_metric_inventory_result", "department_total")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "store_metric_inventory_result", "department_total")])]
});
addInd({
  indicator_id: "mind_grp", name: "Group total sample",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_group", "group_total", "tab_a")],
  source_versions: [ver("v", "2026-11-01", "", [wtSrc("s", "m_group", "group_total", "tab_a")])]
});
addInd({
  indicator_id: "mind_ok", name: "Already overall",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  sources: [wtSrc("s", "m_opt_a", "metric_overall")],
  source_versions: [ver("v", "2026-11-12", "", [wtSrc("s", "m_opt_a", "metric_overall")])]
});
addInd({
  indicator_id: "mind_staff", name: "Численность",
  department_id: "office", is_active: true, source_type: "staff_directory",
  indicator_kind: "worktime",
  sources: [{ source_id: "st", source_type: "staff_directory", source_department_id: "" }]
});
addInd({
  indicator_id: "mind_ts", name: "Табель дни",
  department_id: "office", is_active: true, source_type: "timesheet",
  indicator_kind: "worktime",
  sources: [{ source_id: "t", source_type: "timesheet", source_timesheet_agg: "days" }]
});
addInd({
  indicator_id: "mind_manual", name: "Ручной",
  department_id: "office", is_active: true, source_type: "manual", indicator_kind: "manual",
  sources: []
});
addInd({
  indicator_id: "mind_calc", name: "Расчётный с mid в формуле",
  department_id: "warehouse", is_active: true, source_type: "calculated", indicator_kind: "calculated",
  sources: [wtSrc("src1", "m_opt_a", "department_total")],
  formula_expr: [{ t: "src", id: "src1" }, { t: "op", v: "+" }, { t: "num", v: 1 }]
});
addInd({
  indicator_id: "mind_top", name: "Top-level legacy only",
  department_id: "warehouse", is_active: true, source_type: "worktime_metric",
  source_metric_id: "m_recv", source_result: "department_total",
  sources: [],
  source_versions: [ver("vempty", "2026-11-01", "", [])]
});

const before = snap();
let rep = build();
const after = snap();
assert(before === after, "no mutation");
assert(rep.integrity_ok === true, "integrity");
assert(rep.proposed_from === "2026-11-19", "proposed in report");
assert(rep.summary.ui_worktime >= 10, "ui worktime counted");
assert(rep.summary.overall_na >= 1, "overall_na present");
assert(String(JSON.stringify(rep)).indexOf("Не WorkTime-метрика") === -1, "old label absent in data");

const fixIds = (rep.fix_candidates || []).map(function (x) { return x.indicator_id; });
assert(fixIds.indexOf("mind_065") >= 0, "065 in fix");
assert(fixIds.indexOf("mind_067") >= 0, "067 in fix");
assert(fixIds.indexOf("mind_018") >= 0, "018 checks in fix");
assert(fixIds.indexOf("mind_020") >= 0, "020 visitors in fix");
assert(fixIds.indexOf("mind_025") >= 0, "025 in fix");
assert(fixIds.indexOf("mind_032") < 0, "032 not in fix");
assert(fixIds.indexOf("mind_026") < 0, "026 inventory not in fix");
assert(fixIds.indexOf("mind_grp") < 0, "group not in fix");

const revIds = (rep.review_candidates || []).map(function (x) { return x.indicator_id; });
assert(revIds.indexOf("mind_032") >= 0, "032 in review");
assert(revIds.indexOf("mind_grp") >= 0, "group in review");

const forbIds = (rep.forbidden || []).map(function (x) { return x.indicator_id; });
assert(forbIds.indexOf("mind_026") >= 0, "026 forbidden");

const topRow = (rep.fix_candidates || []).find(function (x) { return x.indicator_id === "mind_top"; });
assert(!!topRow && topRow.from_toplevel === true, "top-level legacy recovered");

const f065 = (rep.fix_candidates || []).find(function (x) { return x.indicator_id === "mind_065"; });
assert(f065.current_value === 400 && f065.proposed_value === 1000, "065 current vs proposed");
assert(f065.proposed_mode === "metric_overall", "065 proposed mode");

const d032 = (rep.review_candidates || []).find(function (x) { return x.indicator_id === "mind_032"; });
assert(d032.current_value === 0, "032 current 0");
assert(d032.overall_value == null, "032 overall no data");
assert(d032.special === "drivers_trips", "032 drivers special");

const staffNa = (rep.overall_na || []).find(function (x) { return x.indicator_id === "mind_staff"; });
assert(!!staffNa && staffNa.reason === "staff_directory", "staff in overall_na");

const calcHit = (rep.formula_wt || []).find(function (x) { return x.indicator_id === "mind_calc"; });
assert(!!calcHit && calcHit.metric_id === "m_opt_a", "formula wt scanned");
assert((rep.fix_candidates || []).filter(function (x) { return x.indicator_id === "mind_calc"; }).length === 0,
  "calculated not double-counted in fix");

const wtUi = rep.worktime_ui || [];
assert(wtUi.some(function (x) { return x.indicator_id === "mind_staff" && !x.in_compare_zone; }), "staff listed in 42 decode");
assert(wtUi.some(function (x) { return x.indicator_id === "mind_065" && x.in_compare_zone; }), "065 in compare");

/* summary buckets exclusive */
const sum = Number(rep.summary.overall || 0) + Number(rep.summary.outdated || 0)
  + Number(rep.summary.review || 0) + Number(rep.summary.overall_na || 0);
assert(sum === Number(rep.summary.checked || 0), "summary exclusive partition");

/* rerun stable */
const rep2 = build();
assert(rep2.summary.checked === rep.summary.checked, "rerun stable");
assert(snap() === after, "still no mutation after rerun");

console.log("wt_spu_worktime_source_audit_harness: OK");
