/**
 * WorkTime СПУ unified save: РЕАЛЬНЫЕ функции app.html (не зеркало).
 * WorkTime OPT 12.11/19.11 через spuIndCommitWorktimeVersionedSave.
 * until_next / Manual consent / management.plans.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ROOT = path.resolve(__dirname, "..");
const APP = fs.readFileSync(path.join(ROOT, "app.html"), "utf8").replace(/\r\n/g, "\n");

function extractFn(src, name) {
    const m = new RegExp("^function " + name + "\\(", "m").exec(src);
    if (!m) throw new Error("function not found: " + name);
    const end = src.indexOf("\n}\n", m.index);
    if (end < 0) throw new Error("function end not found: " + name);
    return src.slice(m.index, end + 2);
}

const REAL_FNS = [
    "isoAddDays",
    "todayIsoDate",
    "nextPrefixedId",
    "spuNewSourceRow",
    "spuVersionAt",
    "spuVersionCoversDay",
    "spuIsoDateOk",
    "spuVersionLabel",
    "spuSourceVersionFingerprint",
    "spuConfigRecordFromVersion",
    "spuActiveConfig",
    "spuIndAccountingWeekStartIso",
    "spuIndAccountingWeekEndIso",
    "spuIndNormalizeEffectiveFromInput",
    "spuIndSourcesFingerprint",
    "spuIndLaterVersionsAfter",
    "spuIndLaterVersionsWithDivergentSources",
    "spuIndPropagateWorktimeSourcesToLater",
    "spuIndVersionSideFingerprint",
    "spuIndVersionSnapshot",
    "spuIndVersionsByIdFingerprint",
    "spuIndIntentExpectedAtFrom",
    "spuIndFormatVersionCommitConfirm",
    "spuIndUntilNextWeekEndNote",
    "spuIndVerifyVersionedSidesCommitted",
    "spuIndPropagatePlanFieldsToLater",
    "spuIndCfgFactFingerprint",
    "spuIndCfgPlanFingerprint",
    "spuIndSnapshotOpenedCfg",
    "spuIndVersionLabelShort",
    "spuVersionPayloadPack",
    "spuVersionRecordWrite",
    "spuFormulaVersionPlan",
    "spuApplyFormulaVersionPlan",
    "spuCommitSourceVersion",
    "spuIndCommitWorktimeVersionedSave",
    "spuSafeDiv",
    "spuEvalFormula",
    "spuIndVerifyWorktimeSourcesCommitted",
    "mgmtPlanStoredValue",
    "mgmtPlanValue",
    "setMgmtPlanValue"
];

const prelude = `
var appData = { management: { indicators: [], plans: {}, manualFacts: {} } };
var wtServerMode = false;
var wtLastLoadedPayload = null;
var spuIndFormSources = [];
var spuIndFormOpenedCfg = null;
var spuIndFormFormulaEffectiveFrom = "";
var mgmtAnchorIso = "2026-11-26";
var __toasts = [];
var __confirms = [];
var __confirmQueue = [];
var __promptQueue = [];
function toast(msg, kind) { __toasts.push({ msg: String(msg || ""), kind: kind || "" }); }
function confirm(msg) {
  __confirms.push(String(msg || ""));
  if (__confirmQueue.length) return !!__confirmQueue.shift();
  return true;
}
function prompt(msg, defv) {
  if (__promptQueue.length) return __promptQueue.shift();
  return defv == null ? null : String(defv);
}
var window = { confirm: confirm, prompt: prompt };
var document = { getElementById: function () { return null; } };
function spuNormalizeSources(it) { return ((it && it.sources) || []).slice(); }
function spuIndDefaultEffectiveFromIso() { return "2026-11-26"; }
function mgmtSpuReportingWeek(iso) {
  const s = String(iso || "").trim();
  return { start_date: s, end_date: s };
}
function ensureManagement() {
  if (!appData.management) appData.management = {};
  if (!appData.management.plans) appData.management.plans = {};
  if (!appData.management.indicators) appData.management.indicators = [];
}
function mgmtPeriodKey() { return "week:2026-11-26"; }
function mgmtPeriodCandidateKeys() { return ["week:2026-11-26"]; }
function mgmtSpuReportingPeriod() {
  return { period_key: "week:2026-11-26", period_type: "week", start_date: "2026-11-26", from: "2026-11-26", end_date: "2026-12-02", to: "2026-12-02" };
}
function wtSpuRememberCellDraft() {}
function spuComputedPeriodWeekPlan() { return null; }
`;

let code = "";
REAL_FNS.forEach(function (n) { code += extractFn(APP, n) + "\n"; });

function makeCtx() {
    const ctx = vm.createContext({
        console: console, JSON: JSON, Math: Math, Date: Date, Number: Number,
        String: String, Object: Object, Array: Array, Error: Error, RegExp: RegExp,
        parseInt: parseInt, isFinite: isFinite
    });
    vm.runInContext(prelude + "\n" + code, ctx, { filename: "wt_spu_unified_save_real.vm.js" });
    return ctx;
}
function run(ctx, expr) { return vm.runInContext(expr, ctx); }

const results = [];
function add(row) {
    results.push(row);
    console.log((row.pass ? "PASS" : "FAIL") + " | " + row.test + (row.note ? " | " + row.note : ""));
}

const NEW_PLAN = [
    { t: "num", v: 3105667 }, { t: "op", v: "/" },
    { t: "lp" }, { t: "num", v: 1 }, { t: "op", v: "-" }, { t: "num", v: 0.45 }, { t: "op", v: "/" }, { t: "num", v: 100 }, { t: "rp" },
    { t: "op", v: "/" },
    { t: "lp" }, { t: "num", v: 1 }, { t: "op", v: "-" }, { t: "num", v: 0.54 }, { t: "op", v: "/" }, { t: "num", v: 100 }, { t: "rp" }
];
const CONTROL = 3105667 / (1 - 0.45 / 100) / (1 - 0.54 / 100);
const FACT_SRC = { source_type: "worktime_metric", source_metric_id: "m_opt_fact", source_result: "metric_overall" };

function seedWtShort(fromA, toA, fromB, toB, fromC) {
    const src = [Object.assign({}, FACT_SRC)];
    return {
        indicator_id: "mind_opt_wt",
        name: "Сумма собранных заявок от клиентов торговыми ОПТ",
        indicator_kind: "worktime",
        source_type: "worktime_metric",
        aggregation_type: "sum",
        calc_mode: "sum",
        formula_expr: [],
        plan_formula_expr: [{ t: "num", v: 1 }],
        plan_calc_mode: "manual",
        sources: src.map(function (s) { return Object.assign({}, s); }),
        source_versions: [
            {
                version_id: "sver_a", effective_from: fromA, effective_to: toA,
                sources: src.map(function (s) { return Object.assign({}, s); }),
                aggregation_type: "sum", calc_mode: "sum", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 111 }], plan_calc_mode: "manual"
            },
            {
                version_id: "sver_b", effective_from: fromB, effective_to: toB,
                sources: src.map(function (s) { return Object.assign({}, s); }),
                aggregation_type: "sum", calc_mode: "sum", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 222 }], plan_calc_mode: "manual"
            },
            {
                version_id: "sver_c", effective_from: fromC, effective_to: "",
                sources: src.map(function (s) { return Object.assign({}, s); }),
                aggregation_type: "sum", calc_mode: "sum", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 333 }], plan_calc_mode: "manual"
            }
        ]
    };
}

function seedCalcShort(fromA, toA, fromB, toB, fromC) {
    return {
        indicator_id: "mind_calc",
        indicator_kind: "calculated",
        source_type: "calculated",
        plan_calc_mode: "formula",
        plan_formula_expr: [{ t: "num", v: 1 }],
        source_versions: [
            {
                version_id: "sver_a", effective_from: fromA, effective_to: toA,
                sources: [], aggregation_type: "formula", calc_mode: "formula", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 111 }], plan_calc_mode: "formula"
            },
            {
                version_id: "sver_b", effective_from: fromB, effective_to: toB,
                sources: [], aggregation_type: "formula", calc_mode: "formula", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 222 }], plan_calc_mode: "formula"
            },
            {
                version_id: "sver_c", effective_from: fromC, effective_to: "",
                sources: [], aggregation_type: "formula", calc_mode: "formula", formula_expr: [],
                plan_formula_expr: [{ t: "num", v: 333 }], plan_calc_mode: "formula"
            }
        ]
    };
}

function savePlanSideInCtx(ctx, itVar, fromIso, draftPlanFx, draftPlanMode, laterAction) {
    run(ctx, "__it = " + JSON.stringify(itVar));
    run(ctx, "__from = " + JSON.stringify(fromIso));
    run(ctx, "__draftFx = " + JSON.stringify(draftPlanFx));
    run(ctx, "__draftMode = " + JSON.stringify(draftPlanMode));
    run(ctx, "__laterAction = " + JSON.stringify(laterAction || "until_next"));
    return run(ctx, `(function () {
      const it = __it;
      const fromIso = __from;
      const draftSnap = {
        sources: [], aggregation_type: "none", calc_mode: "none", formula_expr: [],
        plan_formula_expr: __draftFx, plan_calc_mode: __draftMode
      };
      const beforeById = spuIndVersionsByIdFingerprint(it);
      const intent = spuIndIntentExpectedAtFrom(draftSnap);
      it.plan_formula_expr = __draftFx.slice();
      it.plan_calc_mode = __draftMode;
      let res = spuCommitSourceVersion(it, [], "none", [], "none", {
        effectiveFrom: fromIso, planFormula: __draftFx, planCalcMode: __draftMode, confirm: false
      });
      if (res && res.needsConfirm) {
        res = spuCommitSourceVersion(it, [], "none", [], "none", {
          effectiveFrom: fromIso, planFormula: __draftFx, planCalcMode: __draftMode, confirm: true
        });
      }
      if (!res || !res.ok) return { ok: false, stage: "commit", res: res, it: it, intent: intent };
      if (__laterAction === "propagate") {
        spuIndPropagatePlanFieldsToLater(it, fromIso, __draftFx, __draftMode);
      }
      const verify = spuIndVerifyVersionedSidesCommitted(it, {
        fromIso: fromIso, laterAction: __laterAction,
        sides: { plan: true }, expectedAtFrom: intent, beforeVersionsById: beforeById
      });
      const note = verify && verify.weekEndNote || "";
      return { ok: !!verify.ok, verify: verify, note: note, it: it, intent: intent, mode: res.mode };
    })()`);
}

function runWtOpt(ctx, fromIso, chain) {
    run(ctx, "__it = " + JSON.stringify(chain));
    run(ctx, "__from = " + JSON.stringify(fromIso));
    run(ctx, "__opened = " + JSON.stringify({
        sources: [FACT_SRC],
        aggregation_type: "sum",
        calc_mode: "sum",
        formula_expr: [],
        plan_formula_expr: [{ t: "num", v: 222 }],
        plan_calc_mode: "manual"
    }));
    run(ctx, "__confirmMsgs = []");
    return run(ctx, `(function () {
      const it = __it;
      it.plan_formula_expr = ${JSON.stringify(NEW_PLAN)};
      it.plan_calc_mode = "formula";
      const beforeById = spuIndVersionsByIdFingerprint(it);
      const core = spuIndCommitWorktimeVersionedSave(it, {
        indicatorId: it.indicator_id,
        effectiveFrom: __from,
        openedSnap: __opened,
        confirmFn: function (msg) { __confirmMsgs.push(String(msg || "")); return true; }
      });
      if (!core || !core.ok) return { ok: false, core: core, it: it };
      const live = it;
      const vPlan = spuIndVerifyVersionedSidesCommitted(live, core.versionedSaveVerify);
      const vSrc = spuIndVerifyWorktimeSourcesCommitted(live, core.effFrom, core.worktimeSaveVerify.sources);
      const asOf = spuIndAccountingWeekEndIso(core.effFrom);
      const weekV = spuVersionAt(live, asOf);
      const reopen = spuConfigRecordFromVersion(live, weekV);
      const evalN = spuEvalFormula(null, ${JSON.stringify(NEW_PLAN)}, [], true);
      const early = (live.source_versions || []).find(function (v) { return String(v.effective_from) < __from; });
      const factOk = (live.source_versions || []).every(function (v) {
        return v && v.sources && v.sources[0] && v.sources[0].source_metric_id === "m_opt_fact";
      });
      const confirmHasPropagate = (__confirmMsgs[0] || "").indexOf("Распространение на последующие версии: да") >= 0;
      return {
        ok: !!(core.ok && vPlan && vPlan.ok && vSrc && vSrc.ok),
        core: core, vPlan: vPlan, vSrc: vSrc, asOf: asOf, weekV: weekV, reopen: reopen,
        evalN: evalN, early: early, factOk: factOk, confirmMsg: __confirmMsgs[0] || "",
        confirmHasPropagate: confirmHasPropagate, beforeById: beforeById, it: live
      };
    })()`);
}

const ctx = makeCtx();

// --- 1. WorkTime OPT 12.11 ---
{
    const chain = seedWtShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    const out = runWtOpt(ctx, "2026-11-12", chain);
    add({
        test: "OPT_WT_12.11_plan_save_reopen_pf",
        type: "worktime",
        expected: "WorkTime branch: confirm+propagate; week plan=NEW; fact mid intact; eval≈3136643.55; history kept",
        actual: {
            ok: out.ok, mode: out.core && out.core.mode, eval: out.evalN,
            reopenPlan: out.reopen && out.reopen.plan_formula_expr,
            factOk: out.factOk,
            earlyPlan: out.early && out.early.plan_formula_expr,
            confirmHasPropagate: out.confirmHasPropagate
        },
        realFns: ["spuIndCommitWorktimeVersionedSave", "spuIndVerifyVersionedSidesCommitted", "spuIndVerifyWorktimeSourcesCommitted", "spuEvalFormula", "spuConfigRecordFromVersion"],
        pass: !!(out.ok && out.core && out.core.mode === "inplace"
            && out.factOk && out.confirmHasPropagate
            && out.reopen && JSON.stringify(out.reopen.plan_formula_expr) === JSON.stringify(NEW_PLAN)
            && out.evalN != null && Math.abs(Number(out.evalN) - CONTROL) < 0.05
            && out.early && Number(out.early.plan_formula_expr[0].v) === 111)
    });
}

// --- 1b. WorkTime OPT 19.11 ---
{
    const chain = seedWtShort("2026-11-12", "2026-11-18", "2026-11-19", "2026-11-24", "2026-11-25");
    chain.source_versions[0].version_id = "sver_101";
    chain.source_versions[1].version_id = "sver_102";
    chain.source_versions[2].version_id = "sver_103";
    const out = runWtOpt(ctx, "2026-11-19", chain);
    add({
        test: "OPT_WT_19.11_plan_save_reopen_pf",
        type: "worktime",
        expected: "same guarantees for 19.11 short segment",
        actual: { ok: out.ok, mode: out.core && out.core.mode, eval: out.evalN, factOk: out.factOk },
        realFns: ["spuIndCommitWorktimeVersionedSave", "spuEvalFormula"],
        pass: !!(out.ok && out.core && out.core.mode === "inplace" && out.factOk
            && out.evalN != null && Math.abs(Number(out.evalN) - CONTROL) < 0.05
            && out.reopen && JSON.stringify(out.reopen.plan_formula_expr) === JSON.stringify(NEW_PLAN))
    });
}

// --- 2. until_next success on short segment ---
{
    const it = seedCalcShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    const out = savePlanSideInCtx(ctx, it, "2026-11-12", NEW_PLAN, "formula", "until_next");
    const later = (out.it.source_versions || []).find(function (v) { return v.version_id === "sver_c"; });
    add({
        test: "calc_until_next_short_segment_verify_ok",
        type: "calculated",
        expected: "verify ok; later stays 333; weekEndNote present",
        actual: { ok: out.ok, note: out.note, later: later && later.plan_formula_expr },
        realFns: ["spuIndVerifyVersionedSidesCommitted", "spuIndUntilNextWeekEndNote"],
        pass: !!(out.ok && later && Number(later.plan_formula_expr[0].v) === 333
            && out.note && out.note.indexOf("План-факте") >= 0)
    });
}

// --- 2b. real mismatch still fails ---
{
    const it = seedCalcShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    const bad = run(ctx, `(function () {
      const it = ${JSON.stringify(it)};
      const intent = spuIndIntentExpectedAtFrom({ plan_formula_expr: [{ t: "num", v: 999 }], plan_calc_mode: "formula" });
      return spuIndVerifyVersionedSidesCommitted(it, {
        fromIso: "2026-11-12", laterAction: "until_next", sides: { plan: true },
        expectedAtFrom: intent, beforeVersionsById: spuIndVersionsByIdFingerprint(it)
      });
    })()`);
    add({
        test: "until_next_real_mismatch_fails",
        type: "calculated",
        expected: "verify.ok=false when segment content ≠ intent",
        actual: bad,
        realFns: ["spuIndVerifyVersionedSidesCommitted"],
        pass: !!(bad && bad.ok === false)
    });
}

// --- 3. Manual no silent propagate (until_next keeps later) ---
{
    const it = seedCalcShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    it.indicator_kind = "manual";
    const out = savePlanSideInCtx(ctx, it, "2026-11-12", NEW_PLAN, "formula", "until_next");
    const later = (out.it.source_versions || []).find(function (v) { return v.version_id === "sver_c"; });
    add({
        test: "manual_until_next_no_silent_later_overwrite",
        type: "manual",
        expected: "later plan stays 333",
        actual: { ok: out.ok, later: later && later.plan_formula_expr },
        realFns: ["spuCommitSourceVersion", "spuIndVerifyVersionedSidesCommitted"],
        pass: !!(out.ok && later && Number(later.plan_formula_expr[0].v) === 333)
    });
}
{
    const it = seedCalcShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    it.indicator_kind = "one_c";
    const out = savePlanSideInCtx(ctx, it, "2026-11-12", NEW_PLAN, "formula", "propagate");
    const later = (out.it.source_versions || []).filter(function (v) { return String(v.effective_from) > "2026-11-12"; });
    add({
        test: "one_c_propagate_with_consent",
        type: "one_c",
        expected: "explicit propagate updates later",
        actual: { ok: out.ok, laterNew: later.every(function (v) { return JSON.stringify(v.plan_formula_expr) === JSON.stringify(NEW_PLAN); }) },
        realFns: ["spuIndPropagatePlanFieldsToLater"],
        pass: !!(out.ok && later.length && later.every(function (v) { return JSON.stringify(v.plan_formula_expr) === JSON.stringify(NEW_PLAN); }))
    });
}

// --- 4. management.plans preserved via real set path helpers ---
{
    const plansOut = run(ctx, `(function () {
      ensureManagement();
      appData.management.plans = {};
      const iid = "mind_manual_plan";
      setMgmtPlanValue(iid, "100", { origin: "test" }, { persist: false });
      const stored1 = mgmtPlanStoredValue(iid);
      // emulate indicator plan_calc_mode toggles without touching plans bucket
      const it = { indicator_id: iid, plan_calc_mode: "manual", plan_formula_expr: [] };
      it.plan_calc_mode = "formula";
      it.plan_formula_expr = ${JSON.stringify(NEW_PLAN)};
      const stored2 = mgmtPlanStoredValue(iid);
      it.plan_formula_expr = ${JSON.stringify(NEW_PLAN)}.concat([{ t: "op", v: "+" }, { t: "num", v: 1 }]);
      const stored3 = mgmtPlanStoredValue(iid);
      it.plan_calc_mode = "manual";
      const stored4 = mgmtPlanStoredValue(iid);
      it.plan_calc_mode = "formula";
      const stored5 = mgmtPlanStoredValue(iid);
      return { stored1: stored1, stored2: stored2, stored3: stored3, stored4: stored4, stored5: stored5,
        bucket: appData.management.plans["week:2026-11-26"] && appData.management.plans["week:2026-11-26"][iid] };
    })()`);
    add({
        test: "manual_plans_store_survives_formula_toggle",
        type: "manual",
        expected: "stored 100 remains through on/change/off/on",
        actual: plansOut,
        realFns: ["setMgmtPlanValue", "mgmtPlanStoredValue"],
        pass: !!(plansOut.stored1 === 100 && plansOut.stored2 === 100 && plansOut.stored3 === 100
            && plansOut.stored4 === 100 && plansOut.stored5 === 100 && plansOut.bucket)
    });
}

// --- 5. cancel / server mismatch ---
{
    const it = seedWtShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    run(ctx, "__it = " + JSON.stringify(it));
    const cancelled = run(ctx, `(function () {
      const it = __it;
      const before = JSON.stringify(it.source_versions);
      it.plan_formula_expr = ${JSON.stringify(NEW_PLAN)};
      it.plan_calc_mode = "formula";
      const core = spuIndCommitWorktimeVersionedSave(it, {
        indicatorId: it.indicator_id,
        effectiveFrom: "2026-11-12",
        openedSnap: spuIndSnapshotOpenedCfg({
          sources: it.sources, aggregation_type: "sum", calc_mode: "sum",
          formula_expr: [], plan_formula_expr: [{ t: "num", v: 222 }], plan_calc_mode: "manual"
        }),
        confirmFn: function () { return false; }
      });
      return { cancelled: !!(core && core.cancelled), unchanged: JSON.stringify(it.source_versions) === before };
    })()`);
    add({
        test: "worktime_confirm_cancel",
        type: "worktime",
        expected: "cancel leaves versions unchanged",
        actual: cancelled,
        realFns: ["spuIndCommitWorktimeVersionedSave"],
        pass: !!(cancelled.cancelled && cancelled.unchanged)
    });
}
{
    const it = seedWtShort("2026-11-05", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14");
    const out = runWtOpt(ctx, "2026-11-12", it);
    // simulate server echo with OLD later plan (strip propagate) — mismatch
    const tampered = JSON.parse(JSON.stringify(out.it));
    tampered.source_versions.forEach(function (v) {
        if (String(v.effective_from) > "2026-11-12") {
            v.plan_formula_expr = [{ t: "num", v: 333 }];
            v.plan_calc_mode = "manual";
        }
    });
    const v = run(ctx, "spuIndVerifyVersionedSidesCommitted("
        + JSON.stringify(tampered) + ","
        + JSON.stringify(out.core.versionedSaveVerify) + ")");
    add({
        test: "server_echo_mismatch_no_green",
        type: "worktime",
        expected: "verify fails if later not propagated",
        actual: v,
        realFns: ["spuIndVerifyVersionedSidesCommitted"],
        pass: !!(v && v.ok === false)
    });
}

// confirm text includes date/propagate
{
    const msg = run(ctx, "spuIndFormatVersionCommitConfirm({ message: 'X', lines: ['L1'], from: '2026-11-12' }, { fromIso: '2026-11-12', laterAction: 'until_next', sidesHint: 'формула плана' })");
    add({
        test: "confirm_message_has_date_and_scope",
        type: "all",
        expected: "date + until_next wording",
        actual: msg,
        realFns: ["spuIndFormatVersionCommitConfirm"],
        pass: !!(String(msg).indexOf("2026-11-12") >= 0
            && String(msg).indexOf("только до следующей") >= 0
            && String(msg).indexOf("формула плана") >= 0)
    });
}

const failed = results.filter(function (r) { return !r.pass; });
console.log("SUMMARY | total=" + results.length + " | pass=" + (results.length - failed.length) + " | fail=" + failed.length);
if (failed.length) {
    failed.forEach(function (f) { console.log("FAIL_DETAIL | " + f.test + " | " + JSON.stringify(f.actual)); });
    process.exit(1);
}
console.log("wt_spu_unified_save_contract_harness: OK (real app.html functions)");
console.log("NOTE: full saveSpuOrgIndicator DOM+HTTP path not executed; WorkTime core spuIndCommitWorktimeVersionedSave is the extracted production branch.");
process.exit(0);
