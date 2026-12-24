/**
 * Возвраты: автомаршрут только из настройки причины «Маршрут после создания».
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
assert(createFn.indexOf("crReasonConfiguredStage") !== -1, "create uses configured reason stage");
assert(createFn.indexOf("driver_unload") === -1, "create does not hardcode driver_unload");
assert(createFn.indexOf("extra_on_register") === -1, "create does not force extra by flag");
assert(createFn.indexOf("recount") === -1, "create does not fall back to recount");

const configuredFn = extractFn(APP, "crReasonConfiguredStage");
assert(configuredFn.indexOf("default_stage_id") !== -1, "configured stage reads default_stage_id");
assert(configuredFn.indexOf("driver_unload") === -1, "configured stage has no driver codes");

const defaultStageFn = extractFn(APP, "crDefaultStageForReason");
assert(defaultStageFn.indexOf("crReasonConfiguredStage") !== -1, "default stage helper uses settings");
assert(defaultStageFn.indexOf("driver_unload") === -1, "default stage helper has no code fallback");
assert(defaultStageFn.indexOf('return "recount"') === -1, "default stage helper has no hidden recount");

const routeErrFn = extractFn(APP, "crReasonRouteError");
assert(routeErrFn.indexOf("Настройки → Причины") !== -1, "missing route reports settings error");
assert(routeErrFn.indexOf("default_stage_id") !== -1, "route error checks stored setting");

const ensureFn = extractFn(APP, "ensureCustomerReturns");
assert(ensureFn.indexOf("found.default_stage_id = def.default_stage_id") === -1, "load does not refill existing reason route from factory");
assert(ensureFn.indexOf("found.send_to_recount === false && def.default_stage_id") === -1, "load does not overwrite user route");
assert(ensureFn.indexOf("crDefaultSendToRecount") === -1, "load does not fill recount flag by reason code");

const addReasonFn = extractFn(APP, "crAddReason");
assert(addReasonFn.indexOf('code: "custom"') !== -1, "new reason stays custom");
assert(addReasonFn.indexOf("default_stage_id: stage") !== -1, "new reason stores selected route");
assert(addReasonFn.indexOf("Укажите корректный маршрут после создания") !== -1, "new reason rejects invalid route");

const setStageFn = extractFn(APP, "crSetReasonDefaultStage");
assert(setStageFn.indexOf("r.default_stage_id = next") !== -1, "settings save selected route");
assert(setStageFn.indexOf('|| "recount"') === -1, "invalid settings route is not replaced by recount");

const renameFn = extractFn(APP, "crRenameReason");
assert(renameFn.indexOf("r.name = n") !== -1, "rename updates only the name");
assert(renameFn.indexOf("default_stage_id") === -1, "rename does not change route");

const saveCreateFn = extractFn(APP, "crSaveCreateBatch");
assert(saveCreateFn.indexOf("crReasonRouteError") !== -1, "create stops on invalid reason route");
assert(saveCreateFn.indexOf('it.extra_on_register = it.process_stage === "extra"') !== -1, "extra flag follows create route");
assert(saveCreateFn.indexOf('crReasonCode(it.reason_id) === "extra"') === -1, "create does not set extra by reason code");

const setReasonFn = extractFn(APP, "crSetReason");
assert(setReasonFn.indexOf("crReasonRouteError") !== -1, "reason change checks settings route");
assert(setReasonFn.indexOf('crReasonCode(it.reason_id) === "extra"') === -1, "reason change does not set extra by code");

const extraFn = extractFn(APP, "crIsExtraAdj");
assert(extraFn.indexOf("it.extra_on_register") !== -1, "existing extra flag still recognized");
assert(extraFn.indexOf('c === "extra"') !== -1, "existing extra code still recognized");

const moveFn = extractFn(APP, "crMoveToStage");
assert(moveFn.indexOf("process_stage") !== -1, "manual routing still changes process_stage");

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
assert(APP.indexOf("Обычная причина должна идти на пересчёт") === -1, "self-check no longer requires factory refuse route");
assert(APP.indexOf("должен совпадать с настройкой «Маршрут после создания»") !== -1, "self-check validates user route settings");

const KNOWN = {
  video: "video",
  recount: "recount",
  give: "give",
  rebill: "rebill",
  driver: "driver",
  extra: "extra",
  hold: "hold",
  closed: "closed",
  "на пересчёт": "recount",
  "на водителя": "driver",
  "завершить обработку": "closed"
};

const reasons = [
  { reason_id: "rsn_not_received", code: "not_received", name: "Товар клиент не получил", default_stage_id: "recount" },
  { reason_id: "rsn_not_order", code: "not_order", name: "Не заказывал", default_stage_id: "closed" },
  { reason_id: "rsn_refuse", code: "refuse", name: "Отказ", default_stage_id: "closed" },
  { reason_id: "rsn_driver_not_gave", code: "driver_not_gave", name: "Водитель не отдал", default_stage_id: "closed" },
  { reason_id: "rsn_not_put_wh", code: "not_put_wh", name: "Не положили", default_stage_id: "recount" },
  { reason_id: "rsn_not_fixed", code: "not_fixed", name: "Не зафиксировали", default_stage_id: "recount" },
  { reason_id: "rsn_mismatch", code: "mismatch", name: "Пересорт", default_stage_id: "rebill" },
  { reason_id: "rsn_none", code: "none", name: "Без причины", default_stage_id: "recount" },
  { reason_id: "rsn_defect", code: "defect", name: "Брак", default_stage_id: "closed" },
  { reason_id: "rsn_driver", code: "driver", name: "Водитель", default_stage_id: "driver" },
  { reason_id: "rsn_not_display", code: "not_display", name: "Не выложили", default_stage_id: "recount" },
  { reason_id: "rsn_found_client", code: "found_client", name: "Нашли у клиента", default_stage_id: "rebill" },
  { reason_id: "rsn_strike", code: "strike", name: "Вычерк", default_stage_id: "recount" },
  { reason_id: "rsn_not_in_wh", code: "not_in_wh", name: "Нет на складе", default_stage_id: "recount" },
  { reason_id: "rsn_sales_error", code: "sales_error", name: "Ошибка торгового", default_stage_id: "hold" },
  { reason_id: "rsn_wrong_ship", code: "wrong_ship", name: "Неверная отгрузка", default_stage_id: "recount" },
  { reason_id: "rsn_driver_unload", code: "driver_unload", name: "Ошибка водителя при выгрузке", default_stage_id: "closed" },
  { reason_id: "rsn_terms", code: "terms", name: "Сроки", default_stage_id: "closed" },
  { reason_id: "rsn_recount", code: "recount", name: "Пересчёт", default_stage_id: "recount" },
  { reason_id: "rsn_extra", code: "extra", name: "Лишний товар", default_stage_id: "extra" }
];

function crReasonById(id) {
  return reasons.find(function (r) { return r.reason_id === id; }) || null;
}
function crResolveStageId(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  if (KNOWN[raw]) return KNOWN[raw];
  const lower = raw.toLowerCase();
  return KNOWN[lower] || "";
}
function crReasonConfiguredStage(reasonId) {
  const r = crReasonById(reasonId);
  if (!r) return "";
  return crResolveStageId(r.default_stage_id) || "";
}
function crReasonRouteError(reasonId) {
  if (!reasonId) return "Укажите причину возврата.";
  const r = crReasonById(reasonId);
  if (!r) return "missing";
  if (!r.default_stage_id) return "empty";
  if (!crResolveStageId(r.default_stage_id)) return "invalid";
  return "";
}
function crCreateStageForItemMirror(it) {
  return crReasonConfiguredStage(it && it.reason_id);
}
function extraOnCreate(stage) {
  return stage === "extra";
}
function crIsExtraAdjMirror(it) {
  if (!it) return false;
  if (it.extra_on_register) return true;
  const r = crReasonById(it.reason_id);
  return !!(r && r.code === "extra");
}

reasons.forEach(function (r) {
  const stage = crCreateStageForItemMirror({ reason_id: r.reason_id });
  assert(stage === r.default_stage_id, "create follows setting for " + r.reason_id);
});
assert(crCreateStageForItemMirror({ reason_id: "rsn_refuse" }) === "closed", "refuse follows user closed setting, not factory recount");
assert(crCreateStageForItemMirror({ reason_id: "rsn_driver_unload" }) === "closed", "driver_unload follows closed setting");
assert(crCreateStageForItemMirror({ reason_id: "rsn_driver" }) === "driver", "driver reason still routes to driver");
assert(crCreateStageForItemMirror({ reason_id: "rsn_extra", extra_on_register: true }) === "extra", "extra reason follows extra setting");

const custom = { reason_id: "rsn_custom_1", code: "custom", name: "Новая причина", default_stage_id: "video" };
reasons.push(custom);
assert(crCreateStageForItemMirror({ reason_id: "rsn_custom_1" }) === "video", "custom reason follows selected route");
custom.name = "Переименованная причина";
assert(custom.default_stage_id === "video", "rename keeps route");
assert(crCreateStageForItemMirror({ reason_id: "rsn_custom_1" }) === "video", "renamed reason still uses stored route");
custom.default_stage_id = "rebill";
assert(crCreateStageForItemMirror({ reason_id: "rsn_custom_1" }) === "rebill", "changed route is used on next create");
assert(extraOnCreate(crCreateStageForItemMirror({ reason_id: "rsn_custom_1" })) === false, "non-extra route does not mark extra");
custom.default_stage_id = "extra";
assert(extraOnCreate(crCreateStageForItemMirror({ reason_id: "rsn_custom_1" })) === true, "route extra marks extra goods");

const extraReason = crReasonById("rsn_extra");
extraReason.default_stage_id = "closed";
assert(crCreateStageForItemMirror({ reason_id: "rsn_extra" }) === "closed", "extra code does not force extra route");
assert(extraOnCreate("closed") === false, "extra code without extra route is not extra on create");
extraReason.default_stage_id = "extra";

const broken = { reason_id: "rsn_broken", code: "custom", name: "Без маршрута", default_stage_id: "" };
reasons.push(broken);
assert(crCreateStageForItemMirror({ reason_id: "rsn_broken" }) === "", "missing route does not assign hidden stage");
assert(crReasonRouteError("rsn_broken") === "empty", "missing route is a settings error");
broken.default_stage_id = "неизвестный этап";
assert(crCreateStageForItemMirror({ reason_id: "rsn_broken" }) === "", "invalid route does not assign hidden stage");
assert(crReasonRouteError("rsn_broken") === "invalid", "invalid route is a settings error");
assert(crReasonRouteError("") !== "", "empty reason is an error");

const persisted = JSON.parse(JSON.stringify(reasons));
assert(persisted.find(function (r) { return r.reason_id === "rsn_custom_1"; }).default_stage_id === "extra", "saved reasons keep custom route");
assert(persisted.find(function (r) { return r.reason_id === "rsn_refuse"; }).name === "Отказ", "saved reasons keep names");

assert(crIsExtraAdjMirror({ extra_on_register: true, reason_id: "rsn_refuse", process_stage: "extra" }), "existing extra record stays extra");
assert(crIsExtraAdjMirror({ extra_on_register: false, reason_id: "rsn_extra", process_stage: "extra" }), "existing extra code record stays extra");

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
