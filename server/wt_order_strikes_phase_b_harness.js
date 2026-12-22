/**
 * Вычерки по заявкам, фаза B: журнал в appData, права, без полной ведомости.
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

assert(APP.indexOf('data-hub="strikes"') !== -1, "nav strikes button");
assert(APP.indexOf('id="territoryOrderStrikes"') !== -1, "section");
assert(APP.indexOf("function crParsePasteBlock(") !== -1, "returns parse still present");
assert(APP.indexOf("function crSaveCreateBatch(") !== -1, "returns save still present");
assert(APP.indexOf("#territoryOrderStrikes .cr-tab.on") !== -1, "local active tab style");
assert(APP.indexOf('{ key: "orderStrikes", label: "Вычерки · просмотр журнала" }') !== -1, "view perm");
assert(APP.indexOf('{ key: "orderStrikesEdit", label: "Вычерки · внесение" }') !== -1, "edit perm");
assert(APP.indexOf('{ key: "orderStrikesStock", label: "Вычерки · загрузка остатков" }') !== -1, "stock perm");
assert(extractFn(APP, "normalizeAccessUser").indexOf("orderStrikes") === -1, "no auto-grant of strikes rights");
assert(extractFn(APP, "saveAccessUser").indexOf('p.key === "orderStrikes"') !== -1, "view checkbox stored as view");
assert(extractFn(APP, "leaveWorkspace").indexOf("osClearSessionMemory") !== -1, "logout clears session ledger");
assert(extractFn(APP, "payloadForServerPut").indexOf("osMemStockByDate") === -1, "PUT ignores session stock");
assert(extractFn(APP, "exportBackup").indexOf("osMemStockByDate") === -1, "backup ignores session stock");
assert(extractFn(APP, "osCommitDraft").indexOf("osPersistOps") !== -1, "create persists");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osCanEdit()") !== -1, "journal edit gated by osCanEdit");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf('crEmpOptions(it.picker_employee_id || "", "picker")') !== -1, "journal picker select like returns");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osSetPicker") !== -1, "journal picker change");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osSetQtyAmount") === -1, "saved journal qty/amount are plain text");
assert(APP.indexOf("function osSetQtyAmount(") === -1, "qty/amount editor removed");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osDeleteStrike") !== -1, "journal delete button");
assert(extractFn(APP, "osDeleteStrike").indexOf('confirm("Удалить этот вычерк?")') !== -1, "delete asks confirm");
assert(extractFn(APP, "osPersistJournalOp").indexOf("osRestoreJournalSnapshot") !== -1, "failed save restores snapshot");
assert(extractFn(APP, "osSetPicker").indexOf("osCanEdit()") !== -1, "picker edit requires edit right");
assert(extractFn(APP, "osDeleteStrike").indexOf("osCanEdit()") !== -1, "delete requires edit right");
assert(APP.indexOf("#territoryReturns .cr-head,") !== -1, "returns sticky head scoped");
assert(APP.indexOf("#territoryOrderStrikes .cr-head") !== -1, "strikes sticky head scoped");
assert(/#territoryReturns \.cr-head,[\s\S]*?#territoryOrderStrikes \.cr-head \{[\s\S]*?position:\s*sticky[\s\S]*?top:\s*68px;[\s\S]*?z-index:\s*30/.test(APP), "sticky action heads below topbar");
assert(APP.indexOf("#territoryReturns.section.active") === -1, "returns section height lock removed");
assert(APP.indexOf("#territoryOrderStrikes.section.active") === -1, "strikes section height lock removed");
assert(APP.indexOf("height: calc(100vh - 108px)") === -1, "no workspace height lock");
assert(/#territoryReturns \.cr-wrap,[\s\S]*?#territoryOrderStrikes \.cr-wrap \{[\s\S]*?max-height:\s*none/.test(APP), "returns and strikes wrap grow with page");
assert(APP.indexOf("        .cr-wrap { overflow: auto; max-height: calc(100vh - 250px);") !== -1, "shared wrap keeps table scroll");
assert(/#territoryOrderStrikes \.cr-filter-row \{[\s\S]*?display:\s*flex[\s\S]*?flex-wrap:\s*wrap[\s\S]*?width:\s*max-content/.test(APP), "strikes filters compact row");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osOnFilter(\\'dateFrom\\'") !== -1, "date from filter handler unchanged");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osOnFilter(\\'dateTo\\'") !== -1, "date to filter handler unchanged");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osOnFilter(\\'picker\\'") !== -1, "picker filter handler unchanged");
assert(extractFn(APP, "osOnFilter").indexOf("renderTerritoryOrderStrikes()") !== -1, "filter logic still rerenders journal");
assert(APP.indexOf("        .cr-filters { display: flex; flex-wrap: wrap; gap: 8px; align-items: end; }") !== -1, "shared cr-filters unchanged");
assert(APP.indexOf("        .cr-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; flex-wrap: wrap; }") !== -1, "shared cr-head unchanged");
assert(APP.indexOf("os-qty") === -1 && APP.indexOf("input.os-amount") === -1, "saved journal qty/amount input styles removed");
assert(extractFn(APP, "osRenderDraftTable").indexOf("osLnQty") !== -1, "create draft still edits qty");
assert(extractFn(APP, "osRenderDraftTable").indexOf("osLnAmount") !== -1, "create draft still edits amount");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("+ Внести вычерки") !== -1, "create button remains");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("Загрузить остатки из 1С") !== -1, "stock button remains");
assert(extractFn(APP, "renderTerritoryReturns").indexOf("+ Добавить возврат") !== -1, "returns add button remains");
assert(extractFn(APP, "renderTerritoryReturns").indexOf("crOpenEditor") !== -1, "returns add button handler unchanged");
assert(extractFn(APP, "crSaveCreateBatch").indexOf("osSetPicker") === -1, "returns save untouched");
assert(extractFn(APP, "crSetPicker").indexOf("osSetPicker") === -1, "returns picker setter unchanged");
assert(extractFn(APP, "crPickerSelect").indexOf("crSetPicker") !== -1, "returns picker select unchanged");
assert(APP.indexOf("function osApplyDraftPicker(") !== -1, "draft mass picker stays in create only");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osApplyDraftPicker") === -1, "no mass picker in saved journal");
assert(extractFn(APP, "osCommitDraft").indexOf("Вычерки сохранены.") !== -1, "success toast after save");
assert(extractFn(APP, "osCommitDraft").indexOf("На сервер не сохранены") === -1, "no session-only success");
assert(extractFn(APP, "osRunStockLoad").indexOf("/api/order-strikes/ledger") !== -1, "stock reload persists last ledger");
assert(extractFn(APP, "osRunStockLoad").indexOf("bulk") !== -1, "stock reload still sends journal bulk");
assert(extractFn(APP, "osRunStockLoad").indexOf("financeRec.operations.$bulk") === -1, "does not use finance bulk");
assert(extractFn(APP, "osBuildCreateRows").indexOf("osCanStock()") !== -1, "create applies stock only with stock right");
assert(extractFn(APP, "osCanAccess").indexOf("osCanView") !== -1, "section access is view right");
assert(APP.indexOf("orderStrikes: { items: [] }") !== -1, "default journal store");
assert(APP.indexOf('"orderStrikes.items": "strike_id"') !== -1, "keyed list");
assert(extractFn(APP, "osClearSessionMemory").indexOf("osMemStockByDate = {}") !== -1, "clears ledger memory");
assert(extractFn(APP, "osClearSessionMemory").indexOf("osMemStockLastAsOf") !== -1, "clears last stock date");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osSetView(\\'all\\')") < extractFn(APP, "renderTerritoryOrderStrikes").indexOf("osSetView(\\'in_stock\\')"), "tabs start with all strikes");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("На пересчёт") !== -1, "recount tab present");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("Выдано на пересчёт") !== -1, "issued tab present");
assert(extractFn(APP, "renderTerritoryOrderStrikes").indexOf("Пересчитано") !== -1, "recount column on in-stock tab");
assert(extractFn(APP, "osSetRecounted").indexOf("osCanEdit()") !== -1, "recount mark requires edit right");
assert(extractFn(APP, "osSetRecounted").indexOf("osStrikeInActiveJob") !== -1, "manual mark blocked in active job");
assert(extractFn(APP, "osBuildCreateRows").indexOf("recounted: false") !== -1, "new strike starts unmarked");
assert(extractFn(APP, "osRecountTabHtml").indexOf("/api/") === -1, "recount search has no server request");
assert(extractFn(APP, "exportBackup").indexOf("/api/order-strikes/backup") !== -1, "backup includes strikes aux tables");
assert(extractFn(APP, "importBackup").indexOf("/api/order-strikes/restore") !== -1, "restore writes strikes aux tables");
assert(extractFn(APP, "osIssuedTabHtml").indexOf("Скачать") === -1, "issued tab has no download");
assert(extractFn(APP, "osEnsureAuxData").indexOf("osAuxReady = true") !== -1, "successful aux fetch marks data ready");
assert(extractFn(APP, "osEnsureAuxData").indexOf("osAuxError") !== -1, "aux fetch error is stored separately");
assert(extractFn(APP, "osRunStockLoad").indexOf('|| "ledger"') === -1, "stock load error is not the raw ledger token");

[
  "crParseQty", "crLooksLikeQty", "crTrailingNumRe", "crParseProductQtyLine", "crParsePasteBlock",
  "osProductKey", "osStockNameKey", "osLooksLikeQty", "osIsPasteHeaderLine", "osMapParsedNums",
  "osParseProductQtyLine", "osParsePasteBlock", "osNextAsOfDate", "osStockConfirmedPositive",
  "osJournalFiltered", "osJournalTotals", "osRuDateToIso", "osStockPeriodFromMatrix",
  "osIsStockServiceName", "osNormStockHeaderLabel", "osIsStockNomenclatureHeaderLabel",
  "osIsStockOpeningHeaderLabel", "osFindStockHeaderCols", "osIsStockWarehouseHeader",
  "osParseStockMatrix",
  "osResetStockForDate", "osApplyStockToItem", "osApplyStockForDate", "osCommitStockLoad",
  "ensureOrderStrikes", "osJournalItems", "osBuildStockReloadRows",
  "osSoftKeepJournalAfterMerge"
].forEach(function (name) {
  vm.runInThisContext(extractFn(APP, name));
});

const returnsFour = crParsePasteBlock("Сахар\t-1,000\t80,50\t-80,50");
assert(returnsFour[0].qty === 80.5 && returnsFour[0].amount === -80.5, "returns 4-col parser left unchanged");

const four = osParsePasteBlock("Туалетная бумага Лебедушка 30шт.\t30\t20,3\t609");
assert(four.ok && four.rows[0].qty === 30 && four.rows[0].amount === 609, "strikes 4-col parse");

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
    rows[8 + i] = row;
  });
  return rows;
}

const parsedOk = osParseStockMatrix(stockMatrix("16.12.2026 - 16.12.2026", "Магазин", [
  { name: "Туалетная бумага Лебедушка 30шт", m: "1020" },
  { name: "Сахар", m: "5" }
]), "2026-12-15");
assert(parsedOk.ok, "stock parse ok");

const territoryCompact = [];
territoryCompact[1] = ["Остатки товаров на складах"];
territoryCompact[3] = ["Параметры:", "", "Период: 17.12.2026 - 17.12.2026"];
territoryCompact[6] = ["Номенклатура", "", "", "Начальный остаток", "", "Приход", "", "Расход", "Конечный остаток"];
territoryCompact[7] = ["Товар Территория", "", "", "12", "", "", "", "", "7"];
const territoryParsed = osParseStockMatrix(territoryCompact, "2026-12-16");
assert(territoryParsed.ok, "phase_b territory parse: " + (territoryParsed.error || ""));
assert(territoryParsed.byKey["Товар Территория"] === 12, "phase_b territory opening not ending");

global.appData = {
  orderStrikes: {
    items: [
      {
        strike_id: "os_1",
        product_name: "Туалетная бумага Лебедушка 30шт",
        stock_as_of_date: "2026-12-16",
        stock_qty: null,
        stock_loaded: false,
        stock_load_id: ""
      },
      {
        strike_id: "os_2",
        product_name: "Сахар",
        stock_as_of_date: "2026-12-16",
        stock_qty: 9,
        stock_loaded: true,
        stock_load_id: "old"
      }
    ]
  }
};
global.osMemStockByDate = {};
global.osMemStockLastAsOf = "";
global.wtCloneJson = function (v) { return JSON.parse(JSON.stringify(v)); };
assert(osCommitStockLoad(parsedOk), "ledger kept in session memory");
assert(osMemStockLastAsOf === "2026-12-16", "session remembers last loaded stock date");
assert(!appData.orderStrikes.byKey && !appData.osMemStockByDate, "full ledger not in appData");
assert(Object.keys(osMemStockByDate["2026-12-16"].byKey).length === 2, "session ledger has products");
const reload = osBuildStockReloadRows("2026-12-16");
assert(reload.length === 2, "reload only journal rows");
assert(reload[0].stock_qty === 1020 && reload[0].stock_loaded === true, "confirmed stock for struck item");
assert(JSON.stringify(appData).indexOf("osMemStockByDate") === -1, "appData dump has no session ledger key");
assert(JSON.stringify(reload).indexOf("byKey") === -1, "saved rows have no full ledger");

const later = {
  product_name: "Туалетная бумага Лебедушка 30шт",
  stock_as_of_date: "2026-12-16",
  stock_qty: null,
  stock_loaded: false,
  stock_load_id: ""
};
osApplyStockToItem(later);
assert(later.stock_loaded === true && later.stock_qty === 1020, "later strike gets session stock");

const totBefore = osJournalTotals([
  { amount: 609 },
  { amount: 80.5 }
]);
assert(totBefore.count === 2 && totBefore.amount === 689.5, "totals before edit");
const totAfterEdit = osJournalTotals([
  { amount: 100 },
  { amount: 80.5 }
]);
assert(totAfterEdit.count === 2 && totAfterEdit.amount === 180.5, "totals after amount edit");
const totAfterDelete = osJournalTotals([{ amount: 80.5 }]);
assert(totAfterDelete.count === 1 && totAfterDelete.amount === 80.5, "totals after delete");

const kept = osSoftKeepJournalAfterMerge(
  [{ strike_id: "os_1" }, { strike_id: "os_2" }],
  [{ strike_id: "os_1", qty: 9 }, { strike_id: "os_2" }, { strike_id: "os_new" }],
  [{ strike_id: "os_2" }],
  [{ strike_id: "os_1", qty: 9 }, { strike_id: "os_2" }, { strike_id: "os_new" }]
);
assert(kept.length === 2, "softsync drops deleted strike and keeps unsynced create");
assert(kept[0].strike_id === "os_2" && kept[1].strike_id === "os_new", "softsync keep order");

console.log("OK wt_order_strikes_phase_b_harness");
