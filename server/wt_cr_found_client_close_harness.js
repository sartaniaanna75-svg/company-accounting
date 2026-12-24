/**
 * Возвраты / «На водителя»: «Товар нашли у клиента» → rebill (Перебить, open).
 * Зеркало правил app.html (crToggleFoundClient / crToggleDriver / crIsDriverCase / listing).
 * Без БД / браузера / Timeweb.
 */
"use strict";

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

function crResolveStageId(value) {
  const raw = String(value || "").replace(/\s+/g, " ").trim();
  if (!raw) return "";
  const known = {
    video: "video",
    recount: "recount",
    give: "give",
    rebill: "rebill",
    driver: "driver",
    extra: "extra",
    hold: "hold",
    closed: "closed",
    "завершить обработку": "closed",
    "на водителя": "driver",
    "перебить": "rebill"
  };
  const lower = raw.toLowerCase();
  if (known[raw]) return known[raw];
  if (known[lower]) return known[lower];
  return "";
}

function crStageKind(id) {
  if (id === "closed") return "closed";
  if (id === "hold") return "hold";
  if (id === "extra") return "journal";
  return "queue";
}

function crStageName(id) {
  const names = {
    video: "На видео",
    recount: "На пересчёт",
    give: "Отдать",
    rebill: "Перебить",
    driver: "На водителя",
    closed: "Завершить обработку"
  };
  return names[id] || id || "";
}

function crMoveToStage(it, nextStageId) {
  const next = crResolveStageId(nextStageId);
  if (!it || !next) return false;
  it.process_stage = next;
  const kind = crStageKind(next);
  it.stage_status = (next === "closed" || kind === "closed") ? "done" : "open";
  return true;
}

function crProcessStage(it) {
  if (!it) return "";
  if (it.process_stage) return it.process_stage;
  if (it.charged_to_driver || it.found_at_client) return "closed";
  return "recount";
}

function crStageDisplayQueueId(stageId) {
  if (stageId === "video" || stageId === "recount" || stageId === "give" || stageId === "rebill" || stageId === "driver" || stageId === "extra") {
    return stageId;
  }
  return "";
}

function crItemDisplayQueueId(it) {
  if (!it || it.is_deleted) return "";
  const st = crProcessStage(it);
  const kind = crStageKind(st);
  if (kind === "closed" || kind === "hold") return "";
  return crStageDisplayQueueId(st);
}

function crIsDriverCase(it) {
  if (!it) return false;
  if (it.found_at_client || it.found_at_warehouse) return false;
  if (crProcessStage(it) === "driver") return true;
  if (it.charged_to_driver) return true;
  if (it.recount_result === "driver" && crProcessStage(it) !== "video") return true;
  return false;
}

function crPushHistory(it, action, detail, extra) {
  if (!it.history) it.history = [];
  const row = { action: action, detail: detail || "" };
  if (extra && typeof extra === "object") {
    Object.keys(extra).forEach(function (k) { row[k] = extra[k]; });
  }
  it.history.push(row);
}

function crRefreshCompleted(it) {
  it.completed = !!(it.given_to_client || it.rebilled || it.charged_to_driver || it.found_at_client
    || it.found_at_warehouse || it.recount_result === "refuse" || it.process_stage === "closed");
}

function crStampComplete() {
  return { now: "2026-05-01T12:00:00.000Z", uid: "u1" };
}

function crErrorKind(it) {
  if (!it || it.is_deleted) return null;
  if (it.found_at_warehouse) return null;
  const res = it.recount_result || "";
  if (res === "driver" || it.charged_to_driver || (it.process_stage === "driver" && !it.found_at_client)) {
    return { role: "driver", type: "driver" };
  }
  return null;
}

function makeItem(overrides) {
  return Object.assign({
    return_id: "ret_1",
    process_stage: "driver",
    stage_status: "open",
    charged_to_driver: false,
    charged_at: "",
    charged_by_user_id: "",
    found_at_client: false,
    found_at_client_at: "",
    found_at_client_by_user_id: "",
    found_at_warehouse: false,
    found_at_warehouse_at: "",
    found_at_warehouse_by_user_id: "",
    rebilled: false,
    rebilled_at: "",
    rebilled_by_user_id: "",
    rebilled_date: "",
    recount_result: "driver",
    reason_id: "rsn_driver",
    comment: "исходный комментарий",
    product_name: "Товар А",
    qty: -1,
    amount: -100,
    history: [{ action: "created", detail: "seed" }],
    completed: false
  }, overrides || {});
}

function driverQueueItems(all) {
  const byDisplay = all.filter(function (it) {
    return crItemDisplayQueueId(it) === "driver";
  });
  const journal = all.filter(function (it) {
    return crProcessStage(it) === "driver" || crIsDriverCase(it);
  });
  const seen = {};
  const out = [];
  function add(it) {
    if (!it || it.is_deleted || seen[it.return_id]) return;
    if (it.found_at_client || it.found_at_warehouse) return;
    seen[it.return_id] = true;
    out.push(it);
  }
  byDisplay.forEach(add);
  journal.forEach(add);
  return out;
}

function rebillQueueItems(all) {
  const byDisplay = all.filter(function (it) {
    return crItemDisplayQueueId(it) === "rebill";
  });
  const journal = all.filter(function (it) {
    return it.recount_result === "rebill" || crProcessStage(it) === "rebill";
  });
  const seen = {};
  const out = [];
  function add(it) {
    if (!it || it.is_deleted || seen[it.return_id]) return;
    seen[it.return_id] = true;
    out.push(it);
  }
  byDisplay.forEach(add);
  journal.forEach(add);
  return out;
}

function rebillOpenItems(all) {
  return rebillQueueItems(all).filter(function (it) { return !it.rebilled; });
}

function driverFoundView(all) {
  return all.filter(function (it) { return !!it.found_at_client; });
}

function inAllJournal(all, id) {
  return all.some(function (it) { return it && it.return_id === id && !it.is_deleted; });
}

let confirmAnswer = true;
function confirm() {
  return confirmAnswer;
}

function applyFoundToggle(it, on) {
  if (on) {
    if (it.charged_to_driver) {
      if (!confirm()) return false;
      it.charged_to_driver = false;
      it.charged_at = "";
      it.charged_by_user_id = "";
      crPushHistory(it, "uncharged_to_driver", "cleared_for_found_at_client");
    }
    const fromStage = crProcessStage(it);
    it.found_at_client = true;
    it.found_at_client_at = "2026-05-01T12:00:00.000Z";
    it.found_at_client_by_user_id = "u1";
    crPushHistory(it, "found_at_client", "");
    it.rebilled = false;
    it.rebilled_at = "";
    it.rebilled_by_user_id = "";
    it.rebilled_date = "";
    if (fromStage !== "rebill") {
      if (crMoveToStage(it, "rebill")) {
        it.recount_result = "rebill";
        crPushHistory(it, "stage", crStageName(fromStage) + " → " + crStageName(it.process_stage), {
          return_id: it.return_id,
          stage_from: fromStage,
          stage_to: it.process_stage
        });
      }
    } else if (it.recount_result !== "rebill") {
      it.recount_result = "rebill";
    }
    crRefreshCompleted(it);
    return true;
  }
  const fromStage = crProcessStage(it);
  it.found_at_client = false;
  it.found_at_client_at = "";
  it.found_at_client_by_user_id = "";
  crPushHistory(it, "unfound_at_client", "");
  if ((fromStage === "rebill" || fromStage === "closed") && !it.charged_to_driver) {
    if (crMoveToStage(it, "driver")) {
      if (it.recount_result === "rebill") it.recount_result = "driver";
      crPushHistory(it, "stage", crStageName(fromStage) + " → " + crStageName(it.process_stage), {
        return_id: it.return_id,
        stage_from: fromStage,
        stage_to: it.process_stage
      });
    }
  }
  crRefreshCompleted(it);
  return true;
}

function applyChargedToggle(it, on) {
  if (on) {
    if (it.found_at_client) {
      it.found_at_client = false;
      it.found_at_client_at = "";
      it.found_at_client_by_user_id = "";
      crPushHistory(it, "unfound_at_client", "cleared_for_charged_to_driver");
    }
    const fromStage = crProcessStage(it);
    if (fromStage === "rebill" || fromStage === "closed") {
      if (crMoveToStage(it, "driver")) {
        if (it.recount_result === "rebill") it.recount_result = "driver";
        crPushHistory(it, "stage", crStageName(fromStage) + " → " + crStageName(it.process_stage), {
          return_id: it.return_id,
          stage_from: fromStage,
          stage_to: it.process_stage
        });
      }
    }
    const stamp = crStampComplete();
    it.charged_to_driver = true;
    it.charged_at = stamp.now;
    it.charged_by_user_id = stamp.uid;
    crPushHistory(it, "charged_to_driver", "");
    crRefreshCompleted(it);
    return true;
  }
  it.charged_to_driver = false;
  it.charged_at = "";
  it.charged_by_user_id = "";
  crPushHistory(it, "uncharged_to_driver", "");
  crRefreshCompleted(it);
  return true;
}

function applyRebillDone(it, on) {
  it.rebilled = !!on;
  if (on) {
    it.rebilled_at = "2026-05-02T10:00:00.000Z";
    it.rebilled_by_user_id = "u1";
    if (!it.rebilled_date) it.rebilled_date = "2026-05-02";
    crPushHistory(it, "rebilled", it.rebilled_date);
  } else {
    it.rebilled_at = "";
    it.rebilled_by_user_id = "";
    crPushHistory(it, "unrebilled", "");
  }
  crRefreshCompleted(it);
}

/* 1) Нет галок → во вкладке driver */
{
  const it = makeItem();
  assert(driverQueueItems([it]).length === 1, "1: open driver in tab");
  assert(rebillQueueItems([it]).length === 0, "1: not in rebill");
}

/* 2) Пробито → остаётся во вкладке driver */
{
  const it = makeItem();
  applyChargedToggle(it, true);
  assert(driverQueueItems([it]).length === 1, "2: charged stays in driver");
  assert(it.process_stage === "driver", "2: stage driver");
  assert(!!crErrorKind(it), "2: driver error");
}

/* 3) Нашли у клиента → rebill open, без даты, out of driver */
{
  const it = makeItem({ return_id: "ret_found" });
  const seedHistoryLen = it.history.length;
  applyFoundToggle(it, true);
  assert(it.found_at_client === true, "3: found flag");
  assert(it.process_stage === "rebill", "3: stage rebill");
  assert(it.stage_status === "open", "3: stage open");
  assert(it.recount_result === "rebill", "3: recount_result rebill");
  assert(it.rebilled === false, "3: not rebilled");
  assert(!it.rebilled_date, "3: no rebilled_date");
  assert(driverQueueItems([it]).length === 0, "3: out of driver");
  assert(rebillOpenItems([it]).length === 1, "3: in rebill open");
  assert(inAllJournal([it], "ret_found"), "3: in all journal");
  assert(it.reason_id === "rsn_driver", "3: reason kept");
  assert(it.comment === "исходный комментарий", "3: comment kept");
  assert(it.history[0].action === "created", "3: seed history");
  assert(it.history.length > seedHistoryLen, "3: history appended");
  assert(it.history.some(function (h) { return h.action === "stage" && h.stage_to === "rebill"; }), "3: stage→rebill");
  assert(!crErrorKind(it), "3: not driver error after recount_result rebill");
}

/* 4) Взаимоисключение charged→found: cancel / confirm */
{
  const it = makeItem({ return_id: "ret_mutex" });
  applyChargedToggle(it, true);
  confirmAnswer = false;
  const snap = JSON.stringify(it);
  assert(applyFoundToggle(it, true) === false, "4a: cancel");
  assert(JSON.stringify(it) === snap, "4a: no mutation");
  confirmAnswer = true;
  applyFoundToggle(it, true);
  assert(it.found_at_client === true && it.charged_to_driver === false, "4b: mutex");
  assert(it.process_stage === "rebill" && !it.rebilled, "4b: rebill open");
  assert(driverQueueItems([it]).length === 0, "4b: left driver");
}

/* 5) Снятие found → возврат на driver */
{
  const it = makeItem({ return_id: "ret_unfound" });
  applyFoundToggle(it, true);
  applyFoundToggle(it, false);
  assert(it.found_at_client === false, "5: found cleared");
  assert(it.process_stage === "driver", "5: back to driver");
  assert(it.recount_result === "driver", "5: recount_result driver");
  assert(driverQueueItems([it]).length === 1, "5: back in driver tab");
  assert(rebillQueueItems([it]).length === 0, "5: left rebill journal");
}

/* 6) Legacy found+driver без миграции: out of driver, history intact, не в rebill */
{
  const it = makeItem({
    return_id: "ret_legacy",
    process_stage: "driver",
    found_at_client: true,
    found_at_client_at: "2025-01-01T00:00:00.000Z",
    recount_result: "driver",
    history: [{ action: "legacy", detail: "keep-me" }]
  });
  assert(!crIsDriverCase(it), "6: not driver-case");
  assert(driverQueueItems([it]).length === 0, "6: out of driver");
  assert(rebillQueueItems([it]).length === 0, "6: not auto-moved to rebill");
  assert(inAllJournal([it], "ret_legacy"), "6: in all");
  assert(it.process_stage === "driver", "6: stage unchanged");
  assert(it.history.length === 1 && it.history[0].detail === "keep-me", "6: history untouched");
}

/* 7) Счётчик driver: open + charged, без found */
{
  const open = makeItem({ return_id: "a" });
  const charged = makeItem({ return_id: "b", charged_to_driver: true });
  const found = makeItem({
    return_id: "c",
    found_at_client: true,
    process_stage: "rebill",
    recount_result: "rebill",
    stage_status: "open"
  });
  const legacyFound = makeItem({ return_id: "d", found_at_client: true, process_stage: "driver" });
  const all = [open, charged, found, legacyFound];
  assert(driverQueueItems(all).map(function (x) { return x.return_id; }).sort().join(",") === "a,b", "7: driver badge");
  assert(rebillOpenItems(all).map(function (x) { return x.return_id; }).join(",") === "c", "7: rebill open");
  assert(driverFoundView(all).map(function (x) { return x.return_id; }).sort().join(",") === "c,d", "7: found view");
}

/* 8) found → charged обратно на driver */
{
  const it = makeItem({ return_id: "ret_back" });
  applyFoundToggle(it, true);
  applyChargedToggle(it, true);
  assert(it.found_at_client === false && it.charged_to_driver === true, "8: mutex reverse");
  assert(it.process_stage === "driver", "8: driver");
  assert(driverQueueItems([it]).length === 1, "8: in driver");
}

/* 9) Существующее «Выполнено» на Перебить не ломается */
{
  const it = makeItem({ return_id: "ret_done" });
  applyFoundToggle(it, true);
  applyRebillDone(it, true);
  assert(it.rebilled === true && it.rebilled_date === "2026-05-02", "9: rebilled via existing fields");
  assert(rebillQueueItems([it]).length === 1, "9: stays in rebill journal");
  assert(rebillOpenItems([it]).length === 0, "9: not in open filter");
  assert(it.found_at_client === true && it.reason_id === "rsn_driver", "9: found+reason kept");
}

/* 10) Give-маршрут не затронут */
{
  const give = makeItem({ return_id: "g", process_stage: "give", recount_result: "give", found_at_client: false });
  assert(crItemDisplayQueueId(give) === "give", "10: give queue");
  assert(driverQueueItems([give]).length === 0 && rebillQueueItems([give]).length === 0, "10: not driver/rebill");
}

function applyWarehouseToggle(it, on) {
  if (on) {
    if (it.charged_to_driver) return false;
    if (it.found_at_client) return false;
    const fromStage = crProcessStage(it);
    it.found_at_warehouse = true;
    it.found_at_warehouse_at = "2026-05-01T12:00:00.000Z";
    it.found_at_warehouse_by_user_id = "u1";
    crPushHistory(it, "found_at_warehouse", "Товар найден на складе");
    if (fromStage !== "closed") crMoveToStage(it, "closed");
    else it.stage_status = "done";
    crRefreshCompleted(it);
    return true;
  }
  const fromStage = crProcessStage(it);
  it.found_at_warehouse = false;
  it.found_at_warehouse_at = "";
  it.found_at_warehouse_by_user_id = "";
  crPushHistory(it, "unfound_at_warehouse", "");
  if ((fromStage === "closed" || fromStage === "rebill") && !it.charged_to_driver && !it.found_at_client) {
    crMoveToStage(it, "driver");
  }
  crRefreshCompleted(it);
  return true;
}

/* 11) Нашли на складе → closed, out of driver, in all, not driver error */
{
  const it = makeItem({ return_id: "ret_wh" });
  applyWarehouseToggle(it, true);
  assert(it.found_at_warehouse === true, "11: warehouse flag");
  assert(it.process_stage === "closed" && it.stage_status === "done", "11: closed");
  assert(it.completed === true, "11: completed");
  assert(driverQueueItems([it]).length === 0, "11: out of driver");
  assert(inAllJournal([it], "ret_wh"), "11: in all journal");
  assert(!crErrorKind(it), "11: not driver error");
  assert(it.charged_to_driver === false, "11: charged untouched");
}

/* 12) Пробито + склад: не снимать Пробито автоматически */
{
  const it = makeItem({ return_id: "ret_wh_charged" });
  applyChargedToggle(it, true);
  const snap = JSON.stringify(it);
  assert(applyWarehouseToggle(it, true) === false, "12: warehouse blocked while charged");
  assert(JSON.stringify(it) === snap, "12: no mutation");
  assert(it.charged_to_driver === true && it.found_at_warehouse === false, "12: charged kept");
  assert(driverQueueItems([it]).length === 1, "12: stays in driver");
}

/* 13) Закрытая водительская причина не держится во вкладке по коду */
{
  const closedUnload = makeItem({
    return_id: "ret_closed_unload",
    process_stage: "closed",
    stage_status: "done",
    recount_result: "",
    reason_id: "rsn_driver_unload"
  });
  assert(!crIsDriverCase(closedUnload), "13: closed unload is not driver-case");
  assert(driverQueueItems([closedUnload]).length === 0, "13: closed unload out of driver tab");
}

/* 14) Ручная передача на водителя сохраняется */
{
  const manual = makeItem({
    return_id: "ret_manual",
    process_stage: "driver",
    recount_result: "driver",
    reason_id: "rsn_none"
  });
  assert(crIsDriverCase(manual), "14: manual driver case");
  assert(driverQueueItems([manual]).length === 1, "14: manual stays in driver");
  assert(!!crErrorKind(manual), "14: manual counts as driver error");
}

/* 15) Снятие складской отметки возвращает в «На водителя» из общего журнала */
{
  const it = makeItem({ return_id: "ret_unwh" });
  applyWarehouseToggle(it, true);
  applyWarehouseToggle(it, false);
  assert(it.found_at_warehouse === false, "15: warehouse cleared");
  assert(it.process_stage === "driver", "15: back to driver");
  assert(driverQueueItems([it]).length === 1, "15: back in driver tab");
}

console.log("OK wt_cr_found_client_close_harness");
