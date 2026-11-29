/**
 * READ-ONLY аудит источников СПУ × WorkTime: реальные функции app.html.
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
var __factCalls = [];
var __metricMap = {};
var __overallByMid = {};
var __legacyByMid = {};
var __builtinIds = { metric_sales: true, metric_checks: true };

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
function shopMetricCatalogById(id) {
  return __metricMap[String(id || "")] || null;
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
      metric_sales: { id: "metric_sales", name: "Выручка", department_id: "shop" },
      m_group: { id: "m_group", name: "Групповая метрика", department_id: "warehouse" }
    };
    __overallByMid = { m_opt_a: 2970822.2, m_opt_b: 2952985.9, metric_sales: 100000, m_group: 500 };
    __legacyByMid = { m_opt_a: 530770.2, m_opt_b: 2422969.7, metric_sales: 100000, m_group: 120 };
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

/* ---------- tests ---------- */
resetFacts();
assert(vm.runInContext("spuWtSourceAuditIsLegacyMode('department_total')", ctx) === true, "legacy dept");
assert(vm.runInContext("spuWtSourceAuditIsLegacyMode('metric_overall')", ctx) === false, "overall not legacy");
assert(vm.runInContext("spuWtSourceAuditFormatNum(null)", ctx) === "нет данных", "null ≠ zero");
assert(vm.runInContext("spuWtSourceAuditFormatNum(0)", ctx) === "0", "explicit zero");

/* 1) home≠host / legacy gap + overall ok + no mutation */
resetFacts();
addInd({
  indicator_id: "mind_023",
  name: "Сумма собранных заявок",
  department_id: "warehouse",
  is_active: true,
  reporting_week_start_day: 3,
  sources: [{
    source_id: "s1",
    source_type: "worktime_metric",
    source_metric_id: "m_opt_a",
    source_result: "department_total"
  }],
  source_versions: [{
    version_id: "v1",
    effective_from: "2026-11-12",
    effective_to: "",
    sources: [{
      source_id: "s1",
      source_type: "worktime_metric",
      source_metric_id: "m_opt_a",
      source_result: "department_total"
    }]
  }],
  plan_calc_mode: "manual",
  plan_formula_expr: []
});
addInd({
  indicator_id: "mind_ok",
  name: "Уже overall",
  department_id: "warehouse",
  is_active: true,
  sources: [{
    source_id: "s2",
    source_type: "worktime_metric",
    source_metric_id: "m_opt_b",
    source_result: "metric_overall"
  }],
  source_versions: [{
    version_id: "vok",
    effective_from: "2026-11-12",
    sources: [{
      source_id: "s2",
      source_type: "worktime_metric",
      source_metric_id: "m_opt_b",
      source_result: "metric_overall"
    }]
  }]
});
addInd({
  indicator_id: "mind_manual",
  name: "Ручной",
  department_id: "office",
  is_active: true,
  source_type: "manual",
  sources: []
});
const before1 = snap();
let rep = build();
const after1 = snap();
assert(before1 === after1, "no mutation after legacy/overall audit");
assert(rep.integrity_ok === true, "integrity ok");
assert(rep.summary.checked === 3, "checked 3");
assert(rep.summary.outdated === 1, "outdated 1");
assert(rep.summary.overall === 1, "overall 1");
assert(rep.summary.non_worktime === 1, "non wt 1");
const gapRow = (rep.rows || []).find(function (r) { return r.indicator_id === "mind_023"; });
assert(!!gapRow, "gap row present");
assert(gapRow.delta_status === "gap", "gap delta");
assert(Math.abs(gapRow.delta - (2970822.2 - 530770.2)) < 0.01, "delta value");
assert(gapRow.fact_period.indexOf("Среда–вторник") >= 0, "wed-tue period for mind_023");
assert(!(rep.rows || []).some(function (r) { return r.indicator_id === "mind_ok"; }), "overall not in problem table");

/* 2) equal legacy still outdated; plans untouched */
resetFacts();
vm.runInContext("__legacyByMid.m_opt_a = 2970822.2;", ctx);
addInd({
  indicator_id: "mind_eq",
  name: "Equal legacy",
  department_id: "warehouse",
  is_active: true,
  sources: [{
    source_id: "s",
    source_type: "worktime_metric",
    source_metric_id: "m_opt_a",
    source_result: "department_total"
  }],
  source_versions: [{
    version_id: "ve",
    effective_from: "2026-11-01",
    sources: [{
      source_id: "s",
      source_type: "worktime_metric",
      source_metric_id: "m_opt_a",
      source_result: "department_total"
    }]
  }]
});
const plansBefore = vm.runInContext("JSON.stringify(appData.management.plans)", ctx);
rep = build();
assert(rep.summary.outdated === 1, "equal still outdated");
assert((rep.rows[0].delta_status === "equal"), "equal status");
assert(rep.rows[0].needs_fix === true, "equal needs fix flag");
assert(vm.runInContext("JSON.stringify(appData.management.plans)", ctx) === plansBefore, "plans independent");

/* 3) group + multi + builtin review */
resetFacts();
addInd({
  indicator_id: "mind_group",
  name: "Group",
  department_id: "warehouse",
  is_active: true,
  sources: [{
    source_id: "g1",
    source_type: "worktime_metric",
    source_metric_id: "m_group",
    source_result: "group_total",
    source_work_tab_id: "tab_a"
  }],
  source_versions: [{
    version_id: "vg",
    effective_from: "2026-11-01",
    sources: [{
      source_id: "g1",
      source_type: "worktime_metric",
      source_metric_id: "m_group",
      source_result: "group_total",
      source_work_tab_id: "tab_a"
    }]
  }]
});
addInd({
  indicator_id: "mind_multi",
  name: "Multi",
  department_id: "warehouse",
  is_active: true,
  sources: [
    { source_id: "a", source_type: "worktime_metric", source_metric_id: "m_opt_a", source_result: "department_total" },
    { source_id: "b", source_type: "worktime_metric", source_metric_id: "m_opt_b", source_result: "metric_overall" }
  ],
  source_versions: [{
    version_id: "vm",
    effective_from: "2026-11-01",
    sources: [
      { source_id: "a", source_type: "worktime_metric", source_metric_id: "m_opt_a", source_result: "department_total" },
      { source_id: "b", source_type: "worktime_metric", source_metric_id: "m_opt_b", source_result: "metric_overall" }
    ]
  }]
});
addInd({
  indicator_id: "mind_sales",
  name: "Shop sales builtin",
  department_id: "shop",
  is_active: true,
  sources: [{
    source_id: "ss",
    source_type: "worktime_metric",
    source_metric_id: "metric_sales",
    source_result: "department_total"
  }],
  source_versions: [{
    version_id: "vs",
    effective_from: "2026-11-01",
    sources: [{
      source_id: "ss",
      source_type: "worktime_metric",
      source_metric_id: "metric_sales",
      source_result: "department_total"
    }]
  }]
});
rep = build();
assert(rep.summary.review >= 1, "review has group/builtin");
assert(rep.summary.outdated === 1, "multi with legacy counts outdated");
const multiRows = (rep.rows || []).filter(function (r) { return r.indicator_id === "mind_multi"; });
assert(multiRows.length === 1, "multi: only legacy source row (overall skipped)");
assert(multiRows[0].metric_id === "m_opt_a", "multi compares source separately");
assert(multiRows[0].multi_source === true, "multi flag");
const groupRow = (rep.rows || []).find(function (r) { return r.indicator_id === "mind_group"; });
assert(groupRow && groupRow.row_kind === "group_total_review", "group review");
const salesRow = (rep.rows || []).find(function (r) { return r.indicator_id === "mind_sales"; });
assert(salesRow && salesRow.builtin === true, "builtin marked");
assert(salesRow.row_kind === "builtin_legacy_review", "builtin review kind");

/* 4) later version risk while active overall */
resetFacts();
addInd({
  indicator_id: "mind_later",
  name: "Later risk",
  department_id: "warehouse",
  is_active: true,
  sources: [{
    source_id: "now",
    source_type: "worktime_metric",
    source_metric_id: "m_opt_a",
    source_result: "metric_overall"
  }],
  source_versions: [
    {
      version_id: "v_now",
      effective_from: "2026-11-12",
      effective_to: "2026-11-25",
      sources: [{
        source_id: "now",
        source_type: "worktime_metric",
        source_metric_id: "m_opt_a",
        source_result: "metric_overall"
      }]
    },
    {
      version_id: "v_later",
      effective_from: "2026-11-26",
      effective_to: "",
      sources: [{
        source_id: "later",
        source_type: "worktime_metric",
        source_metric_id: "m_opt_a",
        source_result: "department_total"
      }]
    }
  ]
});
rep = build();
const laterRows = (rep.rows || []).filter(function (r) {
  return r.indicator_id === "mind_later" && r.version_kind === "later";
});
assert(laterRows.length === 1, "later risk row");
assert(laterRows[0].needs_fix === true, "later needs fix");
assert(rep.summary.outdated === 1 || rep.summary.review >= 1, "later counted");

/* 5) no_data vs zero; thu-wed window; isolated fake does not mutate source */
resetFacts();
vm.runInContext(`
  __overallByMid.m_opt_a = 0;
  delete __legacyByMid.m_opt_a;
`, ctx);
addInd({
  indicator_id: "mind_zero",
  name: "Zero overall",
  department_id: "warehouse",
  is_active: true,
  reporting_week_start_day: 4,
  sources: [{
    source_id: "z",
    source_type: "worktime_metric",
    source_metric_id: "m_opt_a",
    source_result: "department_total",
    source_work_tab_id: "keep_tab"
  }],
  source_versions: [{
    version_id: "vz",
    effective_from: "2026-11-01",
    sources: [{
      source_id: "z",
      source_type: "worktime_metric",
      source_metric_id: "m_opt_a",
      source_result: "department_total",
      source_work_tab_id: "keep_tab"
    }]
  }]
});
const srcBefore = vm.runInContext(
  "JSON.stringify(appData.management.indicators[0].sources[0])",
  ctx
);
rep = build();
const srcAfter = vm.runInContext(
  "JSON.stringify(appData.management.indicators[0].sources[0])",
  ctx
);
assert(srcBefore === srcAfter, "source object unchanged");
const zrow = (rep.rows || []).find(function (r) { return r.indicator_id === "mind_zero"; });
assert(!!zrow, "zero/missing row");
assert(zrow.overall_value === 0, "overall explicit 0");
assert(zrow.current_value == null, "current no_data not coerced to 0");
assert(zrow.delta_status === "current_no_data", "current_no_data status");
assert(zrow.fact_period.indexOf("Четверг–среда") >= 0, "thu-wed period");

const fakeOverall = vm.runInContext(`
  (function () {
    const src = appData.management.indicators[0].sources[0];
    const fake = spuWtSourceAuditFakeFromSource(src, appData.management.indicators[0], true);
    return {
      fakeMode: fake.source_result,
      fakeTab: fake.source_work_tab_id,
      srcMode: src.source_result,
      srcTab: src.source_work_tab_id
    };
  })()
`, ctx);
assert(fakeOverall.fakeMode === "metric_overall", "force overall on fake");
assert(fakeOverall.fakeTab === "", "force clear tab on fake");
assert(fakeOverall.srcMode === "department_total", "original mode kept");
assert(fakeOverall.srcTab === "keep_tab", "original tab kept");

/* 6) rerun stable + incomplete data limitation */
resetFacts();
addInd({
  indicator_id: "mind_miss",
  name: "Missing metric catalog",
  department_id: "warehouse",
  is_active: true,
  sources: [{
    source_id: "m",
    source_type: "worktime_metric",
    source_metric_id: "unknown_mid",
    source_result: "department_total"
  }],
  source_versions: [{
    version_id: "vm2",
    effective_from: "2026-11-01",
    sources: [{
      source_id: "m",
      source_type: "worktime_metric",
      source_metric_id: "unknown_mid",
      source_result: "department_total"
    }]
  }]
});
const r1 = build();
const r2 = build();
assert(r1.summary.checked === r2.summary.checked, "rerun stable count");
assert(r1.integrity_ok && r2.integrity_ok, "rerun integrity");
assert(r1.summary.data_limited === true, "unknown metric → data limited");

console.log("wt_spu_worktime_source_audit_harness: OK");
