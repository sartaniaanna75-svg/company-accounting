/**
 * Подбор вкладки «На пересчёт»: невыданные вычерки, дедуп, дополнительные товары.
 * Искусственные данные. Без БД.
 */
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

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

[
  "osStockNameKey",
  "ensureOrderStrikes",
  "osJournalItems",
  "osStockConfirmedPositive",
  "osStrikeRecounted",
  "osJobIsActive",
  "osActiveStrikeIds",
  "osStrikeInActiveJob",
  "osStrikeUnissued",
  "osRecountNorm",
  "osRecountQueryWords",
  "osRecountNameMatches",
  "osRecountLatestPack",
  "osRecountFoundRows",
  "osRecountSelectedRows",
  "osRecountQtyForName",
  "osRecountSourceMatches",
  "osRecountAutoRows",
  "osRecountExtraRows",
  "osRecountRequiredKeys",
  "osRecountToggle",
  "osRecountSelectFound",
  "osRecountCopyNamesText"
].forEach(function (name) {
  vm.runInThisContext(extractFn(APP, name));
});

global.renderTerritoryOrderStrikes = function () {};
global.osRecountJobs = [];

global.osMemStockByDate = {
  "2026-12-16": {
    load_id: "ld1",
    byKey: {
      "Изюм белый": 4,
      "Изюм чёрный": 2,
      "Сахар": 10,
      "Мёд липовый": 1
    }
  },
  "2026-12-17": {
    load_id: "ld2",
    byKey: {
      "Изюм белый": 7,
      "Мука": 3
    }
  }
};
global.osMemStockLastAsOf = "2026-12-17";
global.osRecountUi = { source: "all", assignee: "", query: "", extra: {}, jobId: "" };
global.appData = {
  orderStrikes: {
    items: [
      {
        strike_id: "os_a1",
        request_date: "2026-12-10",
        product_name: "Сахар",
        picker_employee_id: "p1",
        stock_loaded: true,
        stock_qty: 9,
        recounted: false
      },
      {
        strike_id: "os_a2",
        request_date: "2026-12-18",
        product_name: "Сахар",
        picker_employee_id: "p1",
        stock_loaded: true,
        stock_qty: 8,
        recounted: false
      },
      {
        strike_id: "os_a3",
        request_date: "2026-12-11",
        product_name: "Мука",
        picker_employee_id: "p1",
        stock_loaded: true,
        stock_qty: 3,
        recounted: true,
        recounted_at: "2026-12-21"
      },
      {
        strike_id: "os_b1",
        request_date: "2026-12-12",
        product_name: "Изюм белый",
        picker_employee_id: "p2",
        stock_loaded: true,
        stock_qty: 7
      },
      {
        strike_id: "os_c1",
        request_date: "2026-12-12",
        product_name: "Соль",
        picker_employee_id: "p1",
        stock_loaded: true,
        stock_qty: 0
      }
    ]
  }
};

assert(osRecountNorm("Ёлка").indexOf("елка") !== -1, "yo maps to ye");
assert(osRecountNameMatches("Изюм белый", osRecountQueryWords("белый изюм")), "word order independent");
assert(osRecountNameMatches("Изюм белый", osRecountQueryWords("изюм белый")), "same words");
assert(osRecountNameMatches("Изюм белый", osRecountQueryWords("ИЗЮМ")), "partial and case");
assert(osRecountNameMatches("Мёд липовый", osRecountQueryWords("мед")), "e/yo equivalent");
assert(!osRecountNameMatches("Сахар", osRecountQueryWords("изюм")), "unrelated name rejected");

osRecountUi.query = "изюм";
let found = osRecountFoundRows();
assert(found.length === 1 && found[0].name === "Изюм белый", "search uses last loaded ledger only");
assert(found[0].qty === 7, "stock qty from last ledger");

osMemStockLastAsOf = "2026-12-16";
osRecountUi.query = "изюм";
found = osRecountFoundRows();
assert(found.length === 2, "full loaded statement, not only strikes");
assert(found.some(function (r) { return r.name === "Изюм белый"; }), "white raisin found");
assert(found.some(function (r) { return r.name === "Изюм чёрный"; }), "black raisin found");

osRecountUi.source = "p1";
let autoSelected = osRecountAutoRows();
assert(autoSelected.length === 1 && autoSelected[0].name === "Сахар", "auto pick unfinished in-stock strikes of picker");
assert(autoSelected[0].strike_ids.indexOf("os_a1") !== -1 && autoSelected[0].strike_ids.indexOf("os_a2") !== -1, "same nomenclature keeps all strike_ids");
assert(autoSelected[0].qty === 10, "auto pick uses loaded ledger qty when present");
assert(!autoSelected.some(function (r) { return r.name === "Мука"; }), "recounted strike is not auto picked");
assert(!autoSelected.some(function (r) { return r.name === "Изюм белый"; }), "other picker strike is not mixed in");
assert(!autoSelected.some(function (r) { return r.name === "Соль"; }), "zero stock strike is not in-stock");

osRecountUi.extra[osStockNameKey("Мёд липовый")] = { name: "Мёд липовый", qty: 1 };
autoSelected = osRecountSelectedRows();
assert(autoSelected.some(function (r) { return r.name === "Сахар"; }), "required sugar stays with extras");
assert(autoSelected.some(function (r) { return r.name === "Мёд липовый"; }), "manual similar product stays");

osRecountUi.query = "изюм";
osRecountToggle(osStockNameKey("Изюм белый"), true);
autoSelected = osRecountSelectedRows();
assert(autoSelected.some(function (r) { return r.name === "Изюм белый"; }), "search check adds product to extra list");
assert(autoSelected.some(function (r) { return r.name === "Мёд липовый"; }), "search add keeps previously selected extras");
osRecountToggle(osStockNameKey("Изюм белый"), true);
assert(osRecountSelectedRows().filter(function (r) { return r.name === "Изюм белый"; }).length === 1, "repeat search check does not duplicate");
osRecountUi.query = "сахар";
osRecountSelectFound();
autoSelected = osRecountSelectedRows();
assert(autoSelected.some(function (r) { return r.name === "Мёд липовый"; }), "select found keeps previously selected items");
assert(autoSelected.filter(function (r) { return r.name === "Сахар"; }).length === 1, "select found does not duplicate required sugar");

osRecountJobs = [{
  job_id: "osjob_1",
  status: "issued",
  required_items: [{ key: "Сахар", name: "Сахар", strike_ids: ["os_a1", "os_a2"], done: false }]
}];
osRecountUi.source = "p1";
autoSelected = osRecountAutoRows();
assert(!autoSelected.some(function (r) { return r.name === "Сахар"; }), "strikes in active job leave unissued pick");

osRecountJobs = [];
appData.orderStrikes.items[0].recounted = true;
appData.orderStrikes.items[1].recounted = true;
osRecountUi.source = "p1";
autoSelected = osRecountAutoRows();
assert(!autoSelected.some(function (r) { return r.name === "Сахар"; }), "recounted sugar leaves auto pick");

osRecountUi.source = "p2";
osRecountUi.extra = {};
autoSelected = osRecountAutoRows();
assert(autoSelected.length === 1 && autoSelected[0].name === "Изюм белый", "source change rebuilds list");

osRecountUi.query = "";
assert(osRecountFoundRows().length === 0, "empty query does not dump whole ledger");

const copyText = osRecountCopyNamesText(osRecountSelectedRows());
assert(copyText.split("\n").every(function (line) { return line && line.indexOf("остаток") === -1 && !/^\d+\./.test(line); }), "copy text is names only");
assert(copyText.indexOf("Дата:") === -1 && copyText.indexOf("Товаросборщик:") === -1, "copy text has no service headers");

osMemStockByDate = {};
osMemStockLastAsOf = "";
appData.orderStrikes.items[0].recounted = false;
appData.orderStrikes.items[1].recounted = false;
osRecountUi.source = "p2";
autoSelected = osRecountAutoRows();
assert(autoSelected.length === 1 && autoSelected[0].name === "Изюм белый", "auto pick works without loaded ledger");
assert(autoSelected[0].qty === 7, "without ledger auto pick uses journal stock_qty");

assert(extractFn(APP, "osRecountAutoRows").indexOf("request_date") === -1, "auto pick ignores request date");
assert(extractFn(APP, "osRecountTabHtml").indexOf("osSetRecounted") === -1, "building list does not mark recounted");
assert(extractFn(APP, "osRecountTabHtml").indexOf("/api/") === -1, "recount search has no server request");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Сначала загрузите остатки") === -1, "recount tab is not blocked without ledger");
assert(extractFn(APP, "osRecountTabHtml").indexOf("osRecountSetSource") !== -1, "source stays available without ledger");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Выдать на пересчёт") !== -1, "issue button on recount tab");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Обязательный пересчёт") < extractFn(APP, "osRecountTabHtml").indexOf("Поиск номенклатуры"), "required list is above similar-product search");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Поиск номенклатуры") < extractFn(APP, "osRecountTabHtml").indexOf("Дополнительно подобранные товары"), "search is above extra list");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Скопировать номенклатуру") === -1, "copy removed from recount tab");
assert(extractFn(APP, "osRecountTabHtml").indexOf("osRecountPrintList") === -1, "print removed from recount tab");
assert(extractFn(APP, "osIssuedTabHtml").indexOf("Скопировать номенклатуру") !== -1, "copy stays on issued tab");
assert(extractFn(APP, "osIssuedTabHtml").indexOf("Пересчитано") !== -1, "complete button on issued tab");
assert(extractFn(APP, "osIssuedTabHtml").indexOf("Печать") === -1, "issued tab has no print");
assert(extractFn(APP, "osIssuedComplete").indexOf("complete_keys") !== -1, "complete can send remaining keys");
assert(extractFn(APP, "osSetRecounted").indexOf("osStrikeInActiveJob") !== -1, "manual mark blocked for active job");
assert(extractFn(APP, "osRecountCopyNamesText").indexOf("остаток") === -1, "copy text has no stock labels");
assert(APP.indexOf("#territoryOrderStrikes .os-recount-list .cr-wrap") !== -1, "main list table has internal scroll");
assert(APP.indexOf("#territoryOrderStrikes .os-recount-found .cr-wrap") !== -1, "search table has internal scroll");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Поиск номенклатуры") !== -1, "search field stays visible without ledger");
assert(extractFn(APP, "osRecountTabHtml").indexOf("disabled") !== -1, "search stays inactive until ledger is saved");
assert(extractFn(APP, "osRecountTabHtml").indexOf("Ведомость 1С на дату") !== -1, "saved ledger date is shown next to search");
assert(extractFn(APP, "osRecountTabHtml").indexOf("ещё ни разу не была успешно сохранена") !== -1, "missing ledger is explained separately from fetch error");
assert(extractFn(APP, "osEnsureAuxData").indexOf("osAuxReady = false") !== -1, "aux fetch error does not mark data ready");
assert(extractFn(APP, "osRetryAuxLoad").indexOf("osAuxReady = false") !== -1, "retry reloads aux data without logout");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("Повторить получение данных") !== -1, "retry button after aux fetch error");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("Выдано на пересчёт") !== -1, "issued tab present");

console.log("OK wt_order_strikes_recount_harness");
