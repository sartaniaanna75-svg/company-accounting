/**
 * FTE-численность СПУ (этап 1): worked/sched, max 1, без Math.round,
 * аутсорсинг=1, territory-дедуп, полнота табеля, freeze-read без записи.
 */
"use strict";

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

function pad(n) {
  return n < 10 ? "0" + n : String(n);
}

function isoFromParts(y, m, d) {
  return y + "-" + pad(m) + "-" + pad(d);
}

/** Чт 19.11.2026 – ср 25.11.2026 */
function weekDays() {
  const start = new Date(2026, 10, 19, 12, 0, 0);
  const out = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i, 12, 0, 0);
    const iso = isoFromParts(d.getFullYear(), d.getMonth() + 1, d.getDate());
    out.push({
      iso: iso,
      month: iso.slice(0, 7),
      day: d.getDate(),
      weekday: d.getDay()
    });
  }
  return out;
}

function dayWeekday(d) {
  if (d.weekday != null) return d.weekday;
  const p = String(d.iso).split("-").map(Number);
  return new Date(p[0], p[1] - 1, p[2], 12, 0, 0).getDay();
}

function isScheduleWeekend(deptCode, dayInfo, status) {
  if (["office", "warehouse", "drivers"].indexOf(deptCode) !== -1 && dayWeekday(dayInfo) === 0) {
    return true;
  }
  if (String(status || "") === "В") return true;
  return false;
}

function isWorked(st) {
  return st === "Я" || st === "О";
}

function isStaffMark(st) {
  return st === "Я" || st === "О" || st === "ОТ" || st === "Б" || st === "Л" || st === "П";
}

function peek(w, empId, day, month) {
  const rec = w && w.timesheet && w.timesheet[month] && w.timesheet[month][empId]
    && w.timesheet[month][empId][day];
  return rec || { status: "" };
}

function fteShare(w, empId, deptCode, days, firedOn) {
  let sched = 0;
  let worked = 0;
  days.forEach(function (d) {
    const iso = String(d.iso).slice(0, 10);
    const st = peek(w, empId, d.day, d.month).status || "";
    if (isScheduleWeekend(deptCode, d, st)) return;
    sched += 1;
    if (firedOn && iso >= firedOn) return;
    if (isWorked(st)) worked += 1;
  });
  if (sched <= 0) return null;
  const share = worked / sched;
  return share > 1 ? 1 : share;
}

function isActive(e, weekEnd) {
  if (!e || e.id === "self_checkout") return false;
  const fo = e.fired_on ? String(e.fired_on).slice(0, 10) : "";
  if (fo) return fo > weekEnd;
  return e.jobStatus !== "fired";
}

function scopeCodes(deptCode) {
  if (deptCode === "territory") return ["office", "warehouse", "drivers"];
  if (deptCode) return [deptCode];
  return ["shop", "office", "warehouse", "drivers"];
}

function headcountEquivalentLive(workspaces, deptCode, days) {
  const codes = scopeCodes(deptCode);
  const weekEnd = days.length ? String(days[days.length - 1].iso).slice(0, 10) : "";
  const seen = {};
  let sum = 0;
  codes.forEach(function (code) {
    const w = workspaces[code];
    if (!w) return;
    (w.employees || []).forEach(function (e) {
      if (!e || !e.id || seen[e.id] || e.id === "self_checkout") return;
      seen[e.id] = true;
      if (e.outsourcing === true) {
        if (isActive(e, weekEnd)) sum += 1;
        return;
      }
      const share = fteShare(w, e.id, code, days, e.fired_on ? String(e.fired_on).slice(0, 10) : "");
      if (share != null) sum += share;
    });
  });
  return sum;
}

function timesheetComplete(workspaces, deptCode, days) {
  const codes = scopeCodes(deptCode);
  const seen = {};
  let ok = true;
  codes.forEach(function (code) {
    if (!ok) return;
    const w = workspaces[code];
    if (!w) return;
    (w.employees || []).forEach(function (e) {
      if (!ok || !e || !e.id || seen[e.id] || e.id === "self_checkout") return;
      seen[e.id] = true;
      if (e.outsourcing === true) return;
      const fo = e.fired_on ? String(e.fired_on).slice(0, 10) : "";
      days.forEach(function (d) {
        if (!ok) return;
        const iso = String(d.iso).slice(0, 10);
        if (fo && iso >= fo) return;
        const st = peek(w, e.id, d.day, d.month).status || "";
        if (isScheduleWeekend(code, d, st)) return;
        if (!isStaffMark(st)) ok = false;
      });
    });
  });
  return ok;
}

function fillWeek(w, empId, statusByIso) {
  if (!w.timesheet) w.timesheet = {};
  weekDays().forEach(function (d) {
    if (!w.timesheet[d.month]) w.timesheet[d.month] = {};
    if (!w.timesheet[d.month][empId]) w.timesheet[d.month][empId] = {};
    const st = statusByIso[d.iso] != null ? statusByIso[d.iso] : "";
    w.timesheet[d.month][empId][d.day] = { status: st };
  });
}

function mapStatuses(pattern) {
  const days = weekDays();
  const o = {};
  days.forEach(function (d, i) {
    o[d.iso] = pattern[i] || "";
  });
  return o;
}

function approx(a, b) {
  return Math.abs(Number(a) - Number(b)) < 1e-9;
}

const days = weekDays();
assert(days[0].weekday === 4, "thu");
assert(days[6].weekday === 3, "wed");
assert(days[3].weekday === 0, "sun");

// 1 full 5-day (В weekends)
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "В", "Я", "Я", "В"]));
  assert(approx(headcountEquivalentLive({ shop: w }, "shop", days), 1), "1 full5");
}

// 1b full 6-day territory (вс выходной)
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "", "Я", "Я", "Я"]));
  assert(approx(fteShare(w, "a", "office", days, ""), 1), "1b full6");
  assert(approx(headcountEquivalentLive({ office: w }, "office", days), 1), "1b office");
}

// 2 schedule weekends В do not reduce
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "В", "Я", "Я", "В"]));
  assert(approx(headcountEquivalentLive({ shop: w }, "shop", days), 1), "2 weekends");
}

// 3 of 5 = 0.6
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "В", "ОТ", "ОТ", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.6), "3of5");
  assert(approx(headcountEquivalentLive({ shop: w }, "shop", days), 0.6), "3of5 sum");
}

// 3 of 6 = 0.5
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "", "ОТ", "ОТ", "ОТ"]));
  assert(approx(fteShare(w, "a", "office", days, ""), 0.5), "3of6");
}

// 4 of 5 = 0.8
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "В", "ОТ", "Я", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.8), "4of5");
}

// 2 of 2 shifts = 1
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["В", "В", "Я", "В", "Я", "В", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 1), "2of2");
}

// extra weekend day does not increase / compensate missed schedule day
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "ОТ", "Я", "Я", "Я", "В"]));
  /* office: Sun Я ignored (вс выходной); Wed В; sched=5, worked=4 → 0.8 (не 1) */
  assert(approx(fteShare(w, "a", "office", days, ""), 0.8), "extra sun no compensate");
  const w2 = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w2, "a", mapStatuses(["Я", "Я", "ОТ", "В", "Я", "Я", "Я"]));
  /* shop: Sun В; Wed рабочий; ОТ снижает: sched=6 worked=5 */
  assert(approx(fteShare(w2, "a", "shop", days, ""), 5 / 6), "missed day stays reduced");
}

// partial day / late = full
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["О", "О", "О", "В", "О", "О", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 1), "late full");
}

// vacation / sick / personal / skip
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "В", "ОТ", "Я", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.8), "vac");
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Б", "В", "Я", "Я", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.8), "sick");
  fillWeek(w, "a", mapStatuses(["Я", "Л", "Я", "В", "Я", "Я", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.8), "personal");
  fillWeek(w, "a", mapStatuses(["Я", "Я", "П", "В", "Я", "Я", "В"]));
  assert(approx(fteShare(w, "a", "shop", days, ""), 0.8), "skip");
}

// hire/fire: denom full week. fire Mon after 3 worked of 6 → 0.5
{
  const w = {
    employees: [{ id: "a", jobStatus: "fired", fired_on: "2026-11-23" }],
    timesheet: {}
  };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "Я", "", "Я", "Я", "Я"]));
  assert(approx(fteShare(w, "a", "office", days, "2026-11-23"), 0.5), "fire mid 3/6");
  assert(approx(headcountEquivalentLive({ office: w }, "office", days), 0.5), "fire mid sum");
}

// outsourcing = 1 without timesheet; shop too
{
  const w = {
    employees: [{ id: "o", jobStatus: "working", outsourcing: true }],
    timesheet: {}
  };
  assert(approx(headcountEquivalentLive({ office: w }, "office", days), 1), "out office");
  assert(approx(headcountEquivalentLive({ shop: w }, "shop", days), 1), "out shop");
  assert(timesheetComplete({ office: w }, "office", days) === true, "out does not block complete");
}

// fired outsourcing
{
  const w = {
    employees: [{ id: "o", jobStatus: "fired", fired_on: "2026-11-01", outsourcing: true }],
    timesheet: {}
  };
  assert(approx(headcountEquivalentLive({ office: w }, "office", days), 0), "out fired");
}

// no double / territory vs shop isolation
{
  const shop = {
    employees: [{ id: "x", jobStatus: "working" }],
    timesheet: {}
  };
  const office = {
    employees: [{ id: "x", jobStatus: "working" }],
    timesheet: {}
  };
  fillWeek(shop, "x", mapStatuses(["Я", "Я", "Я", "В", "Я", "Я", "В"]));
  fillWeek(office, "x", mapStatuses(["Я", "Я", "Я", "", "Я", "Я", "В"]));
  assert(approx(headcountEquivalentLive({ shop: shop, office: office }, "", days), 1), "company dedupe");
  assert(approx(headcountEquivalentLive({ shop: shop, office: office }, "territory", days), 1), "terr dedupe");
  assert(approx(headcountEquivalentLive({ shop: shop }, "shop", days), 1), "shop alone");
  const shop2 = {
    employees: [{ id: "s", jobStatus: "working" }],
    timesheet: {}
  };
  const office2 = {
    employees: [{ id: "t", jobStatus: "working" }],
    timesheet: {}
  };
  fillWeek(shop2, "s", mapStatuses(["Я", "Я", "Я", "В", "Я", "Я", "В"]));
  fillWeek(office2, "t", mapStatuses(["Я", "Я", "Я", "", "Я", "Я", "Я"]));
  assert(approx(headcountEquivalentLive({ shop: shop2, office: office2 }, "territory", days), 1), "terr no shop");
  assert(approx(headcountEquivalentLive({ shop: shop2, office: office2 }, "", days), 2), "company both");
}

// no Math.round: keep 12.4 / 12.6
{
  const emps = [];
  const w = { employees: emps, timesheet: {} };
  for (let i = 0; i < 12; i++) {
    const id = "p" + i;
    emps.push({ id: id, jobStatus: "working" });
    fillWeek(w, id, mapStatuses(["Я", "Я", "Я", "В", "Я", "Я", "В"]));
  }
  emps.push({ id: "frac", jobStatus: "working" });
  fillWeek(w, "frac", mapStatuses(["Я", "Я", "ОТ", "В", "ОТ", "ОТ", "В"])); /* 2/5=0.4 */
  assert(approx(headcountEquivalentLive({ shop: w }, "shop", days), 12.4), "no round 12.4");
}

// incomplete timesheet blocks finalize; filled statuses (ОТ) ok
{
  const w = { employees: [{ id: "a", jobStatus: "working" }], timesheet: {} };
  fillWeek(w, "a", mapStatuses(["Я", "Я", "", "В", "Я", "Я", "В"]));
  assert(timesheetComplete({ shop: w }, "shop", days) === false, "incomplete");
  fillWeek(w, "a", mapStatuses(["Я", "Я", "ОТ", "В", "Я", "Я", "В"]));
  assert(timesheetComplete({ shop: w }, "shop", days) === true, "complete with OT");
}

// freeze read: closed without final → null; with final → value; no write
{
  const facts = {};
  function readFrozen(scope, periodKey, closed, live) {
    if (!closed) return { value: live, wrote: false, status: "auto" };
    const week = facts[periodKey];
    const rec = week && week[scope];
    if (rec && rec.status === "final" && rec.value != null) {
      return { value: rec.value, wrote: false, status: "frozen" };
    }
    return { value: null, wrote: false, status: "unfrozen" };
  }
  const live = 12.4;
  const r1 = readFrozen("", "week:2026-11-19", true, live);
  assert(r1.value == null && r1.wrote === false && r1.status === "unfrozen", "closed no final");
  facts["week:2026-11-19"] = { "": { status: "final", value: 12.4, algo: "fte_share_v2_2026_11" } };
  const r2 = readFrozen("", "week:2026-11-19", true, 99);
  assert(approx(r2.value, 12.4) && r2.wrote === false, "frozen kept after roster change");
  const r3 = readFrozen("", "week:2026-11-19", false, live);
  assert(approx(r3.value, live) && r3.status === "auto", "open live");
}

// zero vs missing; safe div
function safeDiv(a, b) {
  const x = Number(a);
  const y = Number(b);
  if (!Number.isFinite(x) || !Number.isFinite(y) || y === 0) return null;
  const out = x / y;
  return Number.isFinite(out) ? out : null;
}
assert(safeDiv(100, 0) == null, "div0");
assert(safeDiv(100, null) == null, "div null");
assert(approx(safeDiv(100, 0.5), 200), "div ok");
assert(headcountEquivalentLive({ shop: { employees: [], timesheet: {} } }, "shop", days) === 0, "zero headcount");

// mgmtReadFromSources: один timesheet/headcount — не через aggregation_type "count"
{
  function aggregateNumbers(values, type) {
    const nums = (values || []).filter(function (v) {
      return v != null && v !== "" && Number.isFinite(Number(v));
    }).map(Number);
    const agg = String(type || "sum");
    if (agg === "count") return nums.length;
    if (!nums.length) return null;
    return nums.reduce(function (a, b) {
      return a + b;
    }, 0);
  }
  function readFromSourcesBypass(srcRead, aggregationType) {
    const use = [{ source_type: "timesheet", source_timesheet_agg: "headcount" }];
    if (use.length === 1 && use[0].source_type === "timesheet"
        && String(use[0].source_timesheet_agg || "") === "headcount") {
      return srcRead;
    }
    const facts = [srcRead.value != null && Number.isFinite(Number(srcRead.value))
      ? Number(srcRead.value) : null];
    const value = aggregateNumbers(facts, aggregationType || "sum");
    return { value: value, status: value == null ? "missing" : "auto" };
  }
  function readFromSourcesLegacyCount(srcRead) {
    const facts = [srcRead.value != null && Number.isFinite(Number(srcRead.value))
      ? Number(srcRead.value) : null];
    const value = aggregateNumbers(facts, "count");
    return { value: value, status: value == null ? "missing" : "auto" };
  }
  const liveFte = { value: 12.4, status: "auto" };
  const unfrozen = { value: null, status: "unfrozen" };
  const frozen = { value: 7.5, status: "auto" };
  const bypassLive = readFromSourcesBypass(liveFte, "count");
  assert(approx(bypassLive.value, 12.4) && bypassLive.status === "auto", "bypass keeps FTE");
  const bypassUnf = readFromSourcesBypass(unfrozen, "count");
  assert(bypassUnf.value == null && bypassUnf.status === "unfrozen", "bypass keeps unfrozen");
  const bypassFin = readFromSourcesBypass(frozen, "count");
  assert(approx(bypassFin.value, 7.5), "bypass keeps frozen value");
  const legacyLive = readFromSourcesLegacyCount(liveFte);
  assert(legacyLive.value === 1, "legacy count collapses FTE to 1");
  const legacyUnf = readFromSourcesLegacyCount(unfrozen);
  assert(legacyUnf.value === 0 && legacyUnf.status === "auto", "legacy count turns unfrozen into 0");
  // days source must still aggregate (no headcount bypass)
  const daysSrc = { source_type: "timesheet", source_timesheet_agg: "days" };
  assert(!(daysSrc.source_type === "timesheet"
    && String(daysSrc.source_timesheet_agg || "") === "headcount"), "days not bypassed");
}

console.log("wt_spu_headcount_fte_harness: OK");
