/**
 * Возвраты: автомаршрут по настройке причины, без жёсткой привязки к кодам driver*.
 * Маркеры app.html + зеркало очереди. Без БД.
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

const createFn = extractFn(APP, "crCreateStageForItem");
assert(createFn.indexOf("default_stage_id") !== -1, "create uses reason default_stage_id");
assert(createFn.indexOf("driver_unload") === -1, "create does not hardcode driver_unload");

const driverCaseFn = extractFn(APP, "crIsDriverCase");
assert(driverCaseFn.indexOf("crIsDriverAdj") === -1, "driver tab case does not use driver reason codes");
assert(driverCaseFn.indexOf("found_at_warehouse") !== -1, "warehouse found leaves driver case");
assert(driverCaseFn.indexOf('recount_result === "driver"') !== -1, "manual recount driver stays driver case");
assert(driverCaseFn.indexOf("charged_to_driver") !== -1, "charged stays driver case");

const inferFn = extractFn(APP, "crInferLegacyStage");
assert(inferFn.indexOf("crIsDriverAdj") === -1, "legacy stage does not use driver reason codes");
assert(inferFn.indexOf("crCreateStageForItem") !== -1, "legacy stage falls back to reason route");

const errorFn = extractFn(APP, "crErrorKind");
assert(errorFn.indexOf("crIsDriverAdj") === -1, "driver stats do not use driver reason codes");
assert(errorFn.indexOf("found_at_warehouse") !== -1, "warehouse found excluded from driver stats");
assert(errorFn.indexOf('res === "driver"') !== -1, "manual driver result still counted");
assert(errorFn.indexOf("charged_to_driver") !== -1, "charged still counted");
assert(errorFn.indexOf('crProcessStage(it) === "driver"') !== -1, "open driver stage still counted");

const warehouseFn = extractFn(APP, "crToggleFoundWarehouse");
assert(warehouseFn.indexOf("charged_to_driver") !== -1, "warehouse toggle checks charged");
assert(warehouseFn.indexOf("1С") !== -1, "charged warehouse warns about 1C");
assert(warehouseFn.indexOf("charged_to_driver = false") === -1, "warehouse does not auto-clear charged");
assert(warehouseFn.indexOf('crMoveToStage(it, "closed")') !== -1, "warehouse closes processing");

const foundFn = extractFn(APP, "crToggleFoundClient");
assert(foundFn.indexOf("Снять отметку «Пробито»") !== -1, "found-at-client keeps existing charged confirm");

const chargedFn = extractFn(APP, "crToggleDriver");
assert(chargedFn.indexOf("Позиция осталась в «На водителя»") !== -1, "charged stays on driver tab");

assert(APP.indexOf("Товар нашли на складе") !== -1, "warehouse checkbox column exists");
assert(APP.indexOf("Товар найден на складе") !== -1, "warehouse result text exists");
assert(APP.indexOf('value="found"') !== -1, "existing found-at-client filter kept");
assert(APP.indexOf("Нашли на складе") === -1, "no extra warehouse filter on driver tab");
assert(extractFn(APP, "crRenderFiltersBar").indexOf("Нашли на складе") === -1, "driver view has no warehouse filter");
assert(extractFn(APP, "crRenderFiltersBar").indexOf('value="found"') !== -1, "existing found-at-client filter kept");

const reasons = [
  { reason_id: "rsn_not_received", default_stage_id: "recount" },
  { reason_id: "rsn_not_order", default_stage_id: "closed" },
  { reason_id: "rsn_refuse", default_stage_id: "closed" },
  { reason_id: "rsn_driver_not_gave", default_stage_id: "closed" },
  { reason_id: "rsn_not_put_wh", default_stage_id: "recount" },
  { reason_id: "rsn_not_fixed", default_stage_id: "recount" },
  { reason_id: "rsn_mismatch", default_stage_id: "rebill" },
  { reason_id: "rsn_none", default_stage_id: "recount" },
  { reason_id: "rsn_defect", default_stage_id: "closed" },
  { reason_id: "rsn_driver", default_stage_id: "driver" },
  { reason_id: "rsn_not_display", default_stage_id: "recount" },
  { reason_id: "rsn_found_client", default_stage_id: "rebill" },
  { reason_id: "rsn_strike", default_stage_id: "recount" },
  { reason_id: "rsn_not_in_wh", default_stage_id: "recount" },
  { reason_id: "rsn_sales_error", default_stage_id: "hold" },
  { reason_id: "rsn_wrong_ship", default_stage_id: "recount" },
  { reason_id: "rsn_driver_unload", default_stage_id: "closed" },
  { reason_id: "rsn_terms", default_stage_id: "closed" },
  { reason_id: "rsn_recount", default_stage_id: "recount" },
  { reason_id: "rsn_extra", default_stage_id: "extra" }
];

function crReasonById(id) {
  return reasons.find(function (r) { return r.reason_id === id; }) || null;
}
function crResolveStageId(value) {
  return String(value || "");
}
function crCreateStageForItemMirror(it) {
  const r = crReasonById(it.reason_id);
  if (r && r.default_stage_id) {
    const st = crResolveStageId(r.default_stage_id);
    if (st) return st;
  }
  return "recount";
}

reasons.forEach(function (r) {
  const stage = crCreateStageForItemMirror({ reason_id: r.reason_id });
  assert(stage === r.default_stage_id, "create follows setting for " + r.reason_id);
});
assert(crCreateStageForItemMirror({ reason_id: "rsn_driver_unload" }) === "closed", "driver_unload follows closed setting");
assert(crCreateStageForItemMirror({ reason_id: "rsn_driver" }) === "driver", "driver reason still routes to driver");

function inDriverTab(it) {
  if (!it || it.found_at_client || it.found_at_warehouse) return false;
  if (it.process_stage === "driver") return true;
  if (it.charged_to_driver) return true;
  if (it.recount_result === "driver" && it.process_stage !== "video") return true;
  return false;
}

assert(!inDriverTab({ process_stage: "closed", reason_id: "rsn_driver_unload" }), "closed unload not on driver tab");
assert(!inDriverTab({ process_stage: "closed", reason_id: "rsn_driver_not_gave" }), "closed driver_not_gave not on driver tab");
assert(inDriverTab({ process_stage: "driver", reason_id: "rsn_driver" }), "driver setting stays on driver tab");
assert(inDriverTab({ process_stage: "driver", reason_id: "rsn_none", recount_result: "driver" }), "manual transfer stays on driver tab");
assert(inDriverTab({ process_stage: "driver", charged_to_driver: true, reason_id: "rsn_driver" }), "charged stays on driver tab");
assert(!inDriverTab({ process_stage: "closed", found_at_warehouse: true, reason_id: "rsn_driver" }), "warehouse found not on driver tab");

console.log("OK wt_cr_returns_routing_harness");
