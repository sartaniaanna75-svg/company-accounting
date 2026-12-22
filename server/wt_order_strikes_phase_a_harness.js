/**
 * Вычерки по заявкам, фаза A: память сессии, журнал, фильтры, вставка, остатки.
 * Искусственные данные. Без БД / saveApp / customerReturns.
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

assert(APP.indexOf('data-hub="strikes"') !== -1, "nav strikes button");
assert(APP.indexOf("Вычерки по заявкам") !== -1, "nav label");
assert(APP.indexOf('id="territoryOrderStrikes"') !== -1, "section");
assert(APP.indexOf("function osCommitDraft(") !== -1, "commit");
assert(APP.indexOf("function crParsePasteBlock(") !== -1, "returns parse still present");
assert(APP.indexOf("function crSaveCreateBatch(") !== -1, "returns save still present");
assert(APP.indexOf("#territoryOrderStrikes .cr-tab.on") !== -1, "local active tab style");
assert(APP.indexOf("#territoryOrderStrikes .cr-tab {") !== -1, "local inactive tab style");
assert(/#territoryOrderStrikes \.cr-tab \{[\s\S]*?background:\s*#f8fafc[\s\S]*?color:\s*#1f2937/.test(APP), "inactive tab light/dark text");
assert(/#territoryOrderStrikes \.cr-tab\.on \{[\s\S]*?background:\s*#2563eb[\s\S]*?color:\s*#fff/.test(APP), "active tab blue/white");
assert(APP.indexOf("Загрузить остатки из 1С") !== -1, "stock button");

const commitSrc = extractFn(APP, "osCommitDraft");
assert(commitSrc.indexOf("customerReturns") === -1, "osCommitDraft must not touch customerReturns");
assert(commitSrc.indexOf("crSaveCreateBatch") === -1, "must not reuse returns save");
assert(commitSrc.indexOf("osPersistOps") !== -1, "create persists journal");
assert(extractFn(APP, "osBuildCreateRows").indexOf("osCanStock()") !== -1, "stock on create only with stock right");

const createSrc = extractFn(APP, "osOpenCreate");
assert(createSrc.indexOf("Выбрать все позиции") !== -1, "select all");
assert(extractFn(APP, "osOnPasteProducts").indexOf("osParsePasteBlock") !== -1, "paste uses strikes parser");
assert(extractFn(APP, "osOnPasteProducts").indexOf("crParsePasteBlock") === -1, "paste must not use returns parser");
assert(extractFn(APP, "osImportProductsField").indexOf("osParsePasteBlock") !== -1, "import uses strikes parser");
assert(extractFn(APP, "osCanAccess").indexOf("osCanView") !== -1, "view right");
assert(extractFn(APP, "crParseProductQtyLine").indexOf("nums.length >= 2") !== -1, "returns parser unchanged shape");

[
  "crParseQty", "crLooksLikeQty", "crTrailingNumRe", "crParseProductQtyLine", "crParsePasteBlock",
  "osProductKey", "osStockNameKey", "osLooksLikeQty", "osIsPasteHeaderLine", "osMapParsedNums",
  "osParseProductQtyLine", "osParsePasteBlock", "osNextAsOfDate", "osStockConfirmedPositive",
  "osJournalFiltered", "osJournalTotals", "osRuDateToIso", "osStockPeriodFromMatrix",
  "osIsStockServiceName", "osNormStockHeaderLabel", "osIsStockNomenclatureHeaderLabel",
  "osIsStockOpeningHeaderLabel", "osFindStockHeaderCols", "osIsStockWarehouseHeader",
  "osParseStockMatrix",
  "osResetStockForDate", "osApplyStockToItem", "osApplyStockForDate", "osCommitStockLoad",
  "ensureOrderStrikes", "osJournalItems"
].forEach(function (name) {
  vm.runInThisContext(extractFn(APP, name));
});

const returnsRows = crParsePasteBlock("В/Д Хмели-сунели 30гр*20\t-5,000\t-350,00\nСахар\t-1,000\t-80,50");
assert(returnsRows.length === 2, "returns parser still parses 3 cols");
assert(returnsRows[0].qty === -5 && returnsRows[0].amount === -350, "returns parser values");
const returnsFour = crParsePasteBlock("Сахар\t-1,000\t80,50\t-80,50");
assert(returnsFour[0].qty === 80.5 && returnsFour[0].amount === -80.5, "returns 4-col parser left unchanged");

const four = osParsePasteBlock("Туалетная бумага Лебедушка 30шт.\t30\t20,3\t609");
assert(four.ok, "4-col parse ok");
assert(four.rows[0].name === "Туалетная бумага Лебедушка 30шт.", "name keeps 30шт.");
assert(four.rows[0].qty === 30, "qty 30");
assert(four.rows[0].amount === 609, "amount 609");

const fourSpace = osParsePasteBlock("Туалетная бумага Лебедушка 30шт. 30 20,3 609");
assert(fourSpace.ok && fourSpace.rows[0].name.indexOf("30шт.") !== -1, "space parse keeps name digits");
assert(fourSpace.rows[0].qty === 30 && fourSpace.rows[0].amount === 609, "space 4-col values");

const three = osParsePasteBlock("Сахар\t-1,000\t-80,50");
assert(three.ok && three.rows[0].qty === -1 && three.rows[0].amount === -80.5, "3-col");

const two = osParsePasteBlock("Сахар\t-1,000");
assert(two.ok && two.rows[0].qty === -1 && two.rows[0].amount == null, "2-col");

const headerSkip = osParsePasteBlock("Номенклатура\tКоличество\tЦена\tСумма\nСахар\t2\t10\t20");
assert(headerSkip.ok && headerSkip.rows.length === 1 && headerSkip.rows[0].qty === 2, "header skipped");

const amb = osParsePasteBlock("Сахар\t1\t2\t3\t4");
assert(!amb.ok, "ambiguous 5 numeric tails rejected");
const ambSpace = osParsePasteBlock("Сахар 1 2 3 4");
assert(!ambSpace.ok, "ambiguous 4 trailing numbers rejected");
const mixedBad = osParsePasteBlock("Сахар\t1\tцена\t20");
assert(!mixedBad.ok, "non-numeric tail rejected");

assert(osProductKey("  Сахар  песок ") === "сахар песок", "legacy product key");
assert(osStockNameKey("  Туалетная   бумага ") === "Туалетная бумага", "stock key keeps case");
assert(osNextAsOfDate("2026-12-15") === "2026-12-16", "next day stock date");

const items = [
  { request_date: "2026-12-10", request_no: "A1", product_name: "A", qty: 1, amount: -10, picker_employee_id: "p1", stock_loaded: true, stock_qty: 3 },
  { request_date: "2026-12-11", request_no: "A2", product_name: "B", qty: 2, amount: -20, picker_employee_id: "p2", stock_loaded: true, stock_qty: 0 },
  { request_date: "2026-12-12", request_no: "A3", product_name: "C", qty: 1, amount: -30, picker_employee_id: "p1", stock_loaded: true, stock_qty: -1 },
  { request_date: "2026-12-13", request_no: "A4", product_name: "D", qty: 1, amount: -40, picker_employee_id: "p1", stock_loaded: false, stock_qty: null },
  { request_date: "2026-12-20", request_no: "A5", product_name: "E", qty: 1, amount: -50, picker_employee_id: "p1", stock_loaded: true, stock_qty: 2 }
];

const inStock = osJournalFiltered(items, { view: "in_stock", dateFrom: "", dateTo: "", picker: "" });
assert(inStock.length === 2, "in_stock only positive loaded");
assert(osJournalTotals(inStock).amount === -60, "in_stock totals ignore zero/neg/unloaded");
assert(APP.indexOf('osUi.view === "in_stock" ? " on" : ""') !== -1, "active tab follows filter");
assert(APP.indexOf('osUi.view === "all" ? " on" : ""') !== -1, "all tab follows filter");

const all = osJournalFiltered(items, { view: "all", dateFrom: "2026-12-11", dateTo: "2026-12-13", picker: "p1" });
assert(all.map(function (x) { return x.request_no; }).join(",") === "A3,A4", "free date + picker");
assert(osJournalTotals(all).count === 2 && osJournalTotals(all).amount === -70, "filtered totals");

assert(!osStockConfirmedPositive({ stock_loaded: false, stock_qty: 5 }), "unloaded not positive");
assert(!osStockConfirmedPositive({ stock_loaded: true, stock_qty: 0 }), "zero not positive");

function stockMatrix(period, warehouse, products) {
  const rows = [];
  rows[1] = ["Ведомость по товарам на складах"];
  rows[3] = ["Параметры:", "", "", "Период: " + period];
  rows[5] = ["Склад", "", "", "", "", "", "", "", "", "", "", "", "Количество"];
  rows[6] = ["Артикул", "", "Номенклатура", "", "", "", "", "", "", "", "", "Ед. изм.", "Начальный остаток", "Приход", "Расход", "Конечный остаток"];
  rows[7] = [warehouse];
  products.forEach(function (p, i) {
    const row = [];
    row[2] = p.name;
    row[11] = "шт";
    row[12] = p.m;
    row[14] = p.out || "";
    row[15] = p.end || "";
    rows[8 + i] = row;
  });
  rows[8 + products.length] = ["Итого"];
  rows[9 + products.length] = ["кг"];
  return rows;
}

const matrixOk = stockMatrix("16.12.2026 - 16.12.2026", "Магазин", [
  { name: " Туалетная бумага Лебедушка 30шт ", m: "1020", out: "30", end: "990" },
  { name: "Пустой остаток", m: "" },
  { name: "Сахар", m: "5" }
]);
const parsedOk = osParseStockMatrix(matrixOk, "2026-12-15");
assert(parsedOk.ok, "stock parse ok: " + (parsedOk.error || ""));
assert(parsedOk.byKey["Туалетная бумага Лебедушка 30шт"] === 1020, "opening stock 1020 not 990");
assert(parsedOk.byKey["Пустой остаток"] == null, "empty M skipped");
assert(parsedOk.byKey["Сахар"] === 5, "second product");
assert(osStockNameKey("Туалетная бумага Лебедушка 30шт.") !== osStockNameKey("Туалетная бумага Лебедушка 30шт"), "stock match stays exact");

const badDate = osParseStockMatrix(matrixOk, "2026-12-16");
assert(!badDate.ok, "wrong request date rejected");

const twoWh = stockMatrix("16.12.2026 - 16.12.2026", "Магазин", [{ name: "Сахар", m: "1" }]);
twoWh[20] = ["Склад2"];
const twoParsed = osParseStockMatrix(twoWh, "2026-12-15");
assert(!twoParsed.ok, "two warehouses rejected");
assert(twoParsed.error.indexOf("несколько складов") !== -1, "two warehouses error text");

function stockMatrixTerritory(period, products) {
  const rows = [];
  rows[1] = ["Остатки товаров на складах"];
  rows[3] = ["Параметры:", "", "Период: " + period];
  rows[6] = ["Номенклатура", "", "", "Начальный остаток", "", "Приход", "", "Расход", "Конечный остаток"];
  products.forEach(function (p, i) {
    const row = [];
    row[0] = p.name;
    row[3] = p.opening;
    row[8] = p.end != null ? p.end : p.opening;
    rows[7 + i] = row;
  });
  return rows;
}

const territoryOk = osParseStockMatrix(stockMatrixTerritory("17.12.2026 - 17.12.2026", [
  { name: " ACTIVE гель д/стирки 1,5л", opening: "16", end: "10" },
  { name: "Сахар песок", opening: "8", end: "8" }
]), "2026-12-16");
assert(territoryOk.ok, "territory compact parse ok: " + (territoryOk.error || ""));
assert(territoryOk.byKey["ACTIVE гель д/стирки 1,5л"] === 16, "territory uses opening D not ending I");
assert(territoryOk.byKey["Сахар песок"] === 8, "territory second product");
assert(!osIsStockWarehouseHeader(["ACTIVE гель д/стирки 1,5л", "", "", "16"], 0), "territory product row is not warehouse");

const noHeader = osParseStockMatrix([
  ["Параметры:", "", "Период: 17.12.2026 - 17.12.2026"],
  ["Товар", "Остаток"]
], "2026-12-16");
assert(!noHeader.ok && noHeader.error.indexOf("номенклатуры") !== -1, "missing nomenclature header");

const noOpening = osParseStockMatrix([
  ["Параметры:", "", "Период: 17.12.2026 - 17.12.2026"],
  ["Номенклатура", "Конечный остаток"],
  ["Сахар", "5"]
], "2026-12-16");
assert(!noOpening.ok && noOpening.error.indexOf("начального остатка") !== -1, "missing opening header");

const ambHeader = [
  ["Параметры:", "", "Период: 17.12.2026 - 17.12.2026"],
  ["Номенклатура", "Номенклатура", "Начальный остаток"],
  ["Сахар", "", "1"]
];
const ambParsed = osParseStockMatrix(ambHeader, "2026-12-16");
assert(!ambParsed.ok && ambParsed.error.indexOf("неоднозначн") !== -1, "ambiguous nomenclature rejected");

global.appData = {
  orderStrikes: {
    items: [
      {
        product_name: "Туалетная бумага Лебедушка 30шт",
        stock_as_of_date: "2026-12-16",
        stock_qty: null,
        stock_loaded: false,
        stock_load_id: ""
      },
      {
        product_name: "Сахар",
        stock_as_of_date: "2026-12-16",
        stock_qty: 9,
        stock_loaded: true,
        stock_load_id: "old"
      },
      {
        product_name: "Пустой остаток",
        stock_as_of_date: "2026-12-16",
        stock_qty: 4,
        stock_loaded: true,
        stock_load_id: "old"
      }
    ]
  }
};
global.osMemStockByDate = {};
global.osMemStockLastAsOf = "";
assert(osCommitStockLoad(parsedOk), "first stock commit");
assert(osMemStockLastAsOf === parsedOk.asOf, "last loaded stock date kept in session");
osApplyStockForDate("2026-12-16");
assert(appData.orderStrikes.items[0].stock_loaded === true && appData.orderStrikes.items[0].stock_qty === 1020, "lebedushka stock applied");
assert(appData.orderStrikes.items[1].stock_loaded === true && appData.orderStrikes.items[1].stock_qty === 5, "sugar replaced old 9");
assert(appData.orderStrikes.items[2].stock_loaded === false && appData.orderStrikes.items[2].stock_qty == null, "empty M stays unconfirmed not 0");

const stockBeforeReject = appData.orderStrikes.items[0].stock_qty;
assert(!osCommitStockLoad(badDate), "failed date does not commit");
assert(appData.orderStrikes.items[0].stock_qty === stockBeforeReject && appData.orderStrikes.items[0].stock_loaded === true, "wrong date keeps current stock");

const parsedReload = osParseStockMatrix(stockMatrix("16.12.2026 - 16.12.2026", "ЛюбойСклад", [
  { name: "Туалетная бумага Лебедушка 30шт", m: "800" }
]), "2026-12-15");
assert(parsedReload.ok, "reload parse: " + (parsedReload.error || ""));
osCommitStockLoad(parsedReload);
osApplyStockForDate("2026-12-16");
assert(appData.orderStrikes.items[0].stock_qty === 800, "reload replaces qty");
assert(appData.orderStrikes.items[1].stock_loaded === false && appData.orderStrikes.items[1].stock_qty == null, "missing product reset to unloaded");

const later = {
  product_name: "Туалетная бумага Лебедушка 30шт",
  stock_as_of_date: "2026-12-16",
  stock_qty: null,
  stock_loaded: false,
  stock_load_id: ""
};
osApplyStockToItem(later);
assert(later.stock_loaded === true && later.stock_qty === 800, "later strike gets current stock");

const missing = {
  product_name: "Нет в файле",
  stock_as_of_date: "2026-12-16",
  stock_qty: null,
  stock_loaded: false
};
osApplyStockToItem(missing);
assert(missing.stock_loaded === false && missing.stock_qty == null, "absent product stays unconfirmed");

const payloadFn = extractFn(APP, "payloadForServerPut");
assert(payloadFn.indexOf("osMemStockByDate") === -1, "PUT ignores session stock");
assert(extractFn(APP, "buildStaffPutPayload").indexOf("orderStrikes") !== -1, "staff PUT can include journal");

assert(APP.indexOf('if (id === "returns" || id === "strikes") id = "office";') !== -1, "hub strikes must not reset");
assert(extractFn(APP, "osRunStockLoad").indexOf("if (!parsed.ok)") !== -1, "failed parse returns before commit");
assert(extractFn(APP, "osRunStockLoad").indexOf("/api/order-strikes/ledger") !== -1, "successful parse saves ledger on server");
assert(extractFn(APP, "osRunStockLoad").indexOf("osXlsxArrayBufferToMatrix") !== -1, "stock load uses strikes xlsx reader");
assert(APP.indexOf("function osXlsxSheetToMatrix(") !== -1, "strikes xlsx sheet parser present");
assert(extractFn(APP, "osXlsxSheetToMatrix").indexOf("<c\\b([^>]*)\\/>") !== -1, "self-closing cells handled");
assert(extractFn(APP, "saveApp").indexOf("osMemStockByDate") === -1, "saveApp ignores session stock");
assert(extractFn(APP, "leaveWorkspace").indexOf("osClearSessionMemory") !== -1, "session ledger cleared on leave");

console.log("OK wt_order_strikes_phase_a_harness");
