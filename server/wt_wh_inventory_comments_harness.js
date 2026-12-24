/**
 * Склад: комментарии к инвентаризации. Маркеры app.html / wt_api.py. Без БД.
 */
"use strict";

const fs = require("fs");
const path = require("path");

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

const ROOT = path.join(__dirname, "..");
const APP = fs.readFileSync(path.join(ROOT, "app.html"), "utf8").replace(/\r\n/g, "\n");
const API = fs.readFileSync(path.join(ROOT, "server", "wt_api.py"), "utf8").replace(/\r\n/g, "\n");

function extractFn(src, name) {
  const m = new RegExp("^function " + name + "\\(", "m").exec(src);
  if (!m) throw new Error("function not found: " + name);
  const end = src.indexOf("\n}\n", m.index);
  if (end < 0) throw new Error("function end not found: " + name);
  return src.slice(m.index, end + 2);
}

assert(API.indexOf('"inventoryComments"') !== -1, "server allows inventoryComments");
assert(APP.indexOf('"inventoryComments"') !== -1, "staff slice includes inventoryComments");
assert(APP.indexOf("deptMetrics.warehouse.inventoryComments.") !== -1, "comment save uses warehouse comments path");
assert(APP.indexOf("Комментарии за период") !== -1, "period button exists");
assert(APP.indexOf('id="whInvCommentsPeriodBtn"') !== -1, "period button id exists");
assert(APP.indexOf("white-space: pre-wrap") !== -1, "period text keeps line breaks");

const fieldsFn = extractFn(APP, "deptManagerRecountServiceFields");
assert(fieldsFn.indexOf('service: "invResult"') !== -1, "inventory result column kept");
assert(fieldsFn.indexOf('service: "invComment"') !== -1, "comment column added after result");
assert(fieldsFn.indexOf('service: "invResult"') < fieldsFn.indexOf('service: "invComment"'), "comment column follows result");

const saveInv = extractFn(APP, "setDeptInventoryValue");
assert(saveInv.indexOf("inventoryComments") === -1, "money save does not write comments");
assert(saveInv.indexOf("deptMetrics.warehouse.inventoryResults.") !== -1, "money save still uses inventoryResults");

const totalsFn = extractFn(APP, "deptInventoryMonthTotals");
assert(totalsFn.indexOf("inventoryComments") === -1, "month totals ignore comments");

const persistDay = extractFn(APP, "deptInventoryPersistDay");
assert(persistDay.indexOf("inventoryComments") === -1, "inventory persist does not touch comments");

const saveCmt = extractFn(APP, "saveWhInvComment");
assert(saveCmt.indexOf("wtPersistExplicitOps") !== -1, "comment save uses narrow OPS");
assert(saveCmt.indexOf("inventoryResults") === -1, "comment save does not write money results");
assert(saveCmt.indexOf("canSaveDeptRecountResponsible") !== -1, "comment save uses warehouse inventory rights");

const closeCmt = extractFn(APP, "closeWhInvCommentModal");
assert(closeCmt.indexOf("несохранённые изменения") !== -1, "unsaved comment warns before close");

const openCmt = extractFn(APP, "openWhInvCommentModal");
assert(openCmt.indexOf("whInvCommentMoneyLine") !== -1, "comment modal shows day amounts");
assert(openCmt.indexOf("textarea") !== -1, "comment modal has multiline field");

const periodFn = extractFn(APP, "renderWhInvCommentsPeriod");
assert(periodFn.indexOf("wh-inv-cmt-text") !== -1, "period list shows full comment text");
assert(periodFn.indexOf("escapeHtml(rec.text)") !== -1, "period text keeps paragraphs via pre-wrap host");

const periodOpen = extractFn(APP, "openWhInvCommentsPeriod");
assert(periodOpen.indexOf("mgmtSpuReportingWeek") !== -1, "period defaults to reporting week");

assert(API.indexOf("def _spu_sum_inventory_results") !== -1, "SPU inventory reader exists");
const spuStart = API.indexOf("def _spu_sum_inventory_results");
const spuEnd = API.indexOf("\ndef ", spuStart + 1);
const spuFn = API.slice(spuStart, spuEnd);
assert(spuFn.indexOf("inventoryComments") === -1, "SPU inventory sum does not read comments");
assert(spuFn.indexOf('root.get("inventoryResults")') !== -1, "SPU still reads inventoryResults");

console.log("OK wt_wh_inventory_comments_harness");
