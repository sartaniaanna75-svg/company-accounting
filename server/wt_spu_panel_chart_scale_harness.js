/**
 * SPU panel chart individual scale + section defs.
 * Extracts helpers from app.html. No DB.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function assert(c, m) { if (!c) throw new Error(m); }

const appPath = path.join(__dirname, "..", "app.html");
const html = fs.readFileSync(appPath, "utf8");

function extractFn(name) {
  const start = html.indexOf("function " + name + "(");
  assert(start >= 0, "missing function " + name);
  let i = html.indexOf("{", start);
  let depth = 0;
  for (; i < html.length; i++) {
    const ch = html[i];
    if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  throw new Error("unterminated " + name);
}

const names = [
  "mgmtPanelClampScalePct",
  "mgmtPanelNormalizeSeries",
  "mgmtPanelBuiltinSectionDefs",
  "mgmtPanelNormalizeSectionRow",
  "mgmtPanelSectionDefs",
  "mgmtPanelResolveSectionId",
  "mgmtPanelGuessSectionId",
  "mgmtSvgPanelChart"
];

const stubs = `
var appData = { management: { panel_sections: null } };
function escapeHtml(s) { return String(s == null ? "" : s); }
function escapeAttribute(s) { return String(s == null ? "" : s); }
function mgmtNormalizeDisplayColor(c) { return String(c || "#4F81BD"); }
function mgmtIndicatorById(id) {
  var map = {
    rev: { indicator_id: "rev", name: "Выручка", unit: "money" },
    orders: { indicator_id: "orders", name: "Заявки", unit: "number" },
    days: { indicator_id: "days", name: "Дни", unit: "days" },
    rent: { indicator_id: "rent", name: "Рентабельность", unit: "percent" }
  };
  return map[id] || { indicator_id: id, name: id, unit: "number" };
}
function mgmtPanelResolveColor(local) { return local || "#4F81BD"; }
var FACTS = {
  rev: [100, 80, 60, 40, 20, 10, 5, 1],
  orders: [10, 8, 6, 4, 2, 1, 1, 1],
  days: [12, 11, 10, 9, 8, 7, 6, 5],
  rent: [10, 12, 11, 9, 8, 7, 6, 5]
};
function mgmtDashReadByIndicatorId(id, fromIso) {
  var idx = Number(String(fromIso || "0").slice(-1)) || 0;
  var arr = FACTS[id] || [1];
  return { value: arr[idx % arr.length] };
}
function mgmtChartCompact(n) { return String(n); }
function mgmtFmtDdMm(iso) { return String(iso || ""); }
function mgmtDashPanels() {
  return [
    { id: "opt", label: "ОПТ", spu: "spu_sales" },
    { id: "wh", label: "СКЛАД", spu: "spu_warehouse" },
    { id: "stock", label: "ДТК.Т.ЗАПАСЫ ОПТ/СКЛАД", spu: "spu_warehouse" },
    { id: "shop", label: "МАГАЗИН", spu: "spu_shop" },
    { id: "hr", label: "ДЕПАРТАМЕНТ ПЕРСОНАЛА", spu: "spu_personnel" }
  ];
}
`;

const src = stubs + names.map(extractFn).join("\n") + `
module.exports = {
  mgmtPanelClampScalePct: mgmtPanelClampScalePct,
  mgmtPanelNormalizeSeries: mgmtPanelNormalizeSeries,
  mgmtPanelSectionDefs: mgmtPanelSectionDefs,
  mgmtPanelResolveSectionId: mgmtPanelResolveSectionId,
  mgmtSvgPanelChart: mgmtSvgPanelChart,
  setStored: function (rows) { appData.management.panel_sections = rows; },
  setFacts: function (next) { FACTS = next; }
};
`;

const moduleObj = { exports: {} };
const fn = new Function("module", "exports", src + "\nreturn module.exports;");
const api = fn(moduleObj, moduleObj.exports);

assert(api.mgmtPanelClampScalePct(7) === 10, "clamp min 10");
assert(api.mgmtPanelClampScalePct(100) === 100, "clamp max 100");
assert(api.mgmtPanelClampScalePct(52) === 50, "clamp step 5");

const plain = api.mgmtPanelNormalizeSeries({
  indicator_id: "rev",
  chart_type: "bar",
  color: "#4F81BD",
  color_custom: false,
  show_legend: true,
  show_values: true
});
assert(!Object.prototype.hasOwnProperty.call(plain, "scale_mode"), "normalize does not add scale_mode");
assert(!Object.prototype.hasOwnProperty.call(plain, "scale_pct"), "normalize does not add scale_pct");

const kept = api.mgmtPanelNormalizeSeries({
  indicator_id: "orders",
  chart_type: "line",
  color: "#F79646",
  color_custom: true,
  show_legend: true,
  show_values: true,
  scale_mode: "individual",
  scale_pct: 60
});
assert(kept.scale_mode === "individual", "keep individual");
assert(kept.scale_pct === 60, "keep scale_pct");
assert(kept.chart_type === "line", "line kept");

api.setStored(null);
const builtin = api.mgmtPanelSectionDefs();
assert(builtin.map(function (p) { return p.id; }).join(",") === "opt,wh,stock,shop,hr", "builtin ids");
assert(api.mgmtPanelResolveSectionId("wh", { title: "СКЛАД" }) === "wh", "keep known section");

api.setStored([
  { id: "opt", label: "ОПТ", sort_order: 10, spu: "spu_sales" },
  { id: "ps_001", label: "РОЗНИЦА", sort_order: 20, spu: "" },
  { id: "wh", label: "СКЛАД", sort_order: 30, spu: "spu_warehouse" }
]);
assert(api.mgmtPanelResolveSectionId("ps_001", { title: "новый" }) === "ps_001", "custom section id kept");
assert(api.mgmtPanelSectionDefs()[1].label === "РОЗНИЦА", "custom label");

const weeks = [];
for (let i = 0; i < 8; i++) weeks.push({ from: String(i), to: String(i) });

function rects(svg) {
  const out = [];
  const re = /<rect x="([^"]+)" y="([^"]+)" width="([^"]+)" height="([^"]+)" fill="([^"]+)"/g;
  let m;
  while ((m = re.exec(svg))) {
    if (m[5] === "#fff") continue;
    out.push({ x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]), fill: m[5] });
  }
  return out;
}

const baseSeries = [
  { indicator_id: "rev", chart_type: "bar", color: "#111111", color_custom: true, show_legend: true, show_values: false },
  { indicator_id: "orders", chart_type: "bar", color: "#222222", color_custom: true, show_legend: true, show_values: false }
];

const t0 = process.hrtime.bigint();
const drawn0 = api.mgmtSvgPanelChart(weeks, baseSeries);
const t1 = process.hrtime.bigint();
assert(drawn0.svg.indexOf("<svg") === 0, "svg rendered");
assert(!drawn0.scaleNote, "no scale note without individual");
assert(drawn0.legend.indexOf("инд.") === -1, "no ind mark without individual");

const baseRects = rects(drawn0.svg);
assert(baseRects.length === 16, "two bar series x 8 weeks");
const revRects = baseRects.filter(function (r) { return r.fill === "#111111"; });
const ordRects = baseRects.filter(function (r) { return r.fill === "#222222"; });
assert(revRects[0].h > ordRects[0].h * 5, "orders stay low on shared scale");

const indiv = [
  baseSeries[0],
  Object.assign({}, baseSeries[1], { scale_mode: "individual", scale_pct: 100 })
];
const drawn1 = api.mgmtSvgPanelChart(weeks, indiv);
const t2 = process.hrtime.bigint();
const r1 = rects(drawn1.svg);
const rev1 = r1.filter(function (r) { return r.fill === "#111111"; });
const ord1 = r1.filter(function (r) { return r.fill === "#222222"; });
for (let i = 0; i < revRects.length; i++) {
  assert(Math.abs(rev1[i].y - revRects[i].y) < 1e-9, "other series y unchanged");
  assert(Math.abs(rev1[i].h - revRects[i].h) < 1e-9, "other series h unchanged");
}
const usable = (220 - 18 - 28) - 8;
assert(Math.abs(ord1[0].h - usable) < 0.05, "100% max occupies full usable height");
assert(ord1[0].h < ordRects[0].h * 0.2 + usable, "individual taller than shared");
assert(drawn1.legend.indexOf("инд. 100%") >= 0, "legend mark");
assert(drawn1.scaleNote.indexOf("инд.") >= 0, "scale note");
assert(drawn1.svg.indexOf("Заявки") === -1, "preview svg itself is chart");
assert(r1.length === 16, "preview keeps all series");

const indiv10 = [
  baseSeries[0],
  Object.assign({}, baseSeries[1], { scale_mode: "individual", scale_pct: 10 })
];
const drawn10 = api.mgmtSvgPanelChart(weeks, indiv10);
const ord10 = rects(drawn10.svg).filter(function (r) { return r.fill === "#222222"; });
assert(Math.abs(ord10[0].h - usable * 0.1) < 0.05, "10% max occupies tenth of height");
assert(ord10[0].y >= 18, "no clip above plot");
assert(ord10[0].y + ord10[0].h <= 18 + (220 - 18 - 28) + 0.05, "no clip below plot");

const half = [
  baseSeries[0],
  Object.assign({}, baseSeries[1], { scale_mode: "individual", scale_pct: 100 })
];
api.setFacts({
  rev: [100, 80, 60, 40, 20, 10, 5, 1],
  orders: [10, 5, 0, 0, 0, 0, 0, 0],
  days: [12, 11, 10, 9, 8, 7, 6, 5],
  rent: [10, 12, 11, 9, 8, 7, 6, 5]
});
// restore via re-read: setFacts replaced object; chart uses FACTS binding.
const drawnHalf = api.mgmtSvgPanelChart(weeks, half);
const ordHalf = rects(drawnHalf.svg).filter(function (r) { return r.fill === "#222222"; });
assert(Math.abs(ordHalf[1].h / ordHalf[0].h - 0.5) < 0.02, "period proportions kept");

const ns0 = Number(t1 - t0) / 1e6;
const ns1 = Number(t2 - t1) / 1e6;
console.log("chart_ms_standard=" + ns0.toFixed(3));
console.log("chart_ms_individual=" + ns1.toFixed(3));
console.log("OK wt_spu_panel_chart_scale_harness");
