/**
 * Стартовая навигация отдела: свежий вход открывает табель, если он разрешён.
 * Маркеры из app.html + зеркало ветки enterAsUser. Без БД / браузера / Timeweb.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

const APP = fs.readFileSync(path.join(__dirname, "..", "app.html"), "utf8").replace(/\r\n/g, "\n");

function extractFn(src, name) {
  const m = new RegExp("^function " + name + "\\(", "m").exec(src);
  if (!m) throw new Error("function not found: " + name);
  const end = src.indexOf("\n}\n", m.index);
  if (end < 0) throw new Error("function end not found: " + name);
  return src.slice(m.index, end + 2);
}

const enterSrc = extractFn(APP, "enterAsUser");
const switchSrc = extractFn(APP, "switchUserWorkspace");
const defaultSrc = extractFn(APP, "defaultSection");

assert(enterSrc.indexOf('pendingOpenSection') !== -1, "enterAsUser must keep F5 pendingOpenSection");
assert(enterSrc.indexOf('if (want && allowedSections().indexOf(want) !== -1) currentSection = want;') !== -1,
  "F5 restore of last allowed section must stay first");
assert(enterSrc.indexOf('currentEntry === "spu"') !== -1, "SPU start must stay");
assert(enterSrc.indexOf('currentEntry === "org"') !== -1, "org start must stay");
assert(enterSrc.indexOf('currentEntry === "financeRec"') !== -1, "financeRec start must stay");
assert(enterSrc.indexOf('currentEntry === "admin"') !== -1, "admin start must stay");
assert(enterSrc.indexOf('legacy_role === "pay"') !== -1, "pay start must stay");
assert(enterSrc.indexOf('legacy_role === "adjust"') !== -1, "adjust start must stay");
assert(enterSrc.indexOf('canEditStaff() && allowedSections().indexOf("fio") !== -1) currentSection = "fio"') === -1,
  "fresh dept login must not start on fio");
assert(enterSrc.indexOf('currentEntry === "dept" && allowedSections().indexOf("timesheet") !== -1) currentSection = "timesheet"') !== -1,
  "fresh dept login must start on timesheet when allowed");
assert(enterSrc.indexOf("currentSection = defaultSection();") !== -1, "fallback defaultSection must stay");
assert(switchSrc.indexOf('canEditStaff() && allowed.indexOf("fio") !== -1) currentSection = "fio"') !== -1,
  "switchUserWorkspace fallback is out of this BUILD scope and must stay");
assert(defaultSrc.indexOf('return allowedSections()[0] || "timesheet";') !== -1, "defaultSection unchanged");

function pickStartSection(opts) {
  const want = opts.want || "";
  const allowed = opts.allowed || [];
  const currentEntry = opts.currentEntry || "dept";
  const legacy = opts.legacy_role || "";
  if (want && allowed.indexOf(want) !== -1) return want;
  if (currentEntry === "spu") return "management";
  if (currentEntry === "org") return "org-chart";
  if (currentEntry === "financeRec") return "financeRec";
  if (currentEntry === "admin") return "summaryStaff";
  if (legacy === "pay") return "salary";
  if (legacy === "adjust") return "salary";
  if (currentEntry === "dept" && allowed.indexOf("timesheet") !== -1) return "timesheet";
  return allowed[0] || "timesheet";
}

const DEPT_CODES = ["shop", "office", "warehouse", "drivers"];
const managerAllowed = ["timesheet", "discipline", "fio", "employees", "metricCatalog", "settings"];
const staffAllowed = ["timesheet", "discipline"];
const noTimesheetAllowed = ["discipline", "fio", "employees"];

DEPT_CODES.forEach(function (code) {
  assert(pickStartSection({
    currentEntry: "dept",
    allowed: managerAllowed,
    canEditStaff: true
  }) === "timesheet", code + ": manager fresh login -> timesheet");
  assert(pickStartSection({
    currentEntry: "dept",
    allowed: staffAllowed
  }) === "timesheet", code + ": staff fresh login -> timesheet");
});

assert(pickStartSection({
  currentEntry: "dept",
  allowed: noTimesheetAllowed
}) === "discipline", "no timesheet.view -> first allowed, not forced timesheet");

assert(pickStartSection({
  currentEntry: "dept",
  allowed: managerAllowed,
  want: "fio"
}) === "fio", "F5 restore last tab fio");

assert(pickStartSection({
  currentEntry: "dept",
  allowed: managerAllowed,
  want: "deptMetrics"
}) === "timesheet", "F5 restore ignored if saved section not allowed; then timesheet");

assert(pickStartSection({ currentEntry: "summary", allowed: ["timesheet", "salary"] }) === "timesheet",
  "summary still uses default first allowed");
assert(pickStartSection({ currentEntry: "spu", allowed: ["management"] }) === "management", "spu unchanged");
assert(pickStartSection({ currentEntry: "org", allowed: ["org-chart"] }) === "org-chart", "org unchanged");
assert(pickStartSection({ currentEntry: "financeRec", allowed: ["financeRec"] }) === "financeRec", "financeRec unchanged");
assert(pickStartSection({ currentEntry: "admin", allowed: ["summaryStaff"] }) === "summaryStaff", "admin unchanged");
assert(pickStartSection({ currentEntry: "summary", allowed: ["salary"], legacy_role: "pay" }) === "salary", "pay unchanged");
assert(pickStartSection({ currentEntry: "summary", allowed: ["salary"], legacy_role: "adjust" }) === "salary", "adjust unchanged");

console.log("OK wt_dept_start_timesheet_harness");
