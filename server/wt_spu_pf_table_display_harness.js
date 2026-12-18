/**
 * Plan-fact table display-only formatters — synthetic checks (no DB).
 * Mirrors mgmtRoundDisplay / mgmtPfFormatValue rules from app.html.
 */
"use strict";

function assert(c, m) { if (!c) throw new Error(m); }

function mgmtRoundDisplay(n, maxFrac) {
  const x = Number(n);
  if (!Number.isFinite(x)) return NaN;
  const f = Math.pow(10, maxFrac == null ? 2 : maxFrac);
  const s = x < 0 ? -1 : 1;
  let r = s * Math.round(Math.abs(x) * f + 1e-10) / f;
  if (r === 0) r = 0;
  return r;
}

function mgmtFormatDisplayNumber(n, maxFrac) {
  const r = mgmtRoundDisplay(n, maxFrac);
  if (!Number.isFinite(r)) return "—";
  let s = r.toLocaleString("ru-RU", {
    minimumFractionDigits: 0,
    maximumFractionDigits: maxFrac == null ? 2 : maxFrac
  });
  if (s.charAt(0) === "-") s = "\u2212" + s.slice(1);
  return s;
}

function mgmtPfKeepFractionUnit(it) {
  const unit = it && it.unit;
  if (unit === "percent" || unit === "people" || unit === "days") return true;
  const name = String((it && it.name) || "");
  if (/оборачиваем/i.test(name)) return true;
  return false;
}

function mgmtPfFormatValue(it, value, status) {
  if (status === "one_c") return "Источник 1С не подключен";
  if (status === "unfrozen") return "не зафиксировано";
  if (status === "error") return "ошибка периода";
  if (value == null || value === "") return "—";
  const n = Number(value);
  if (!Number.isFinite(n)) return "—";
  const unit = it && it.unit;
  if (unit === "money") {
    const r = mgmtRoundDisplay(n, 0);
    if (!Number.isFinite(r)) return "—";
    let s = r.toLocaleString("ru-RU", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0
    });
    if (s.charAt(0) === "-") s = "\u2212" + s.slice(1);
    return s + " \u20BD";
  }
  if (unit === "percent") return mgmtFormatDisplayNumber(n, 2) + "%";
  if (mgmtPfKeepFractionUnit(it)) return mgmtFormatDisplayNumber(n, 2);
  return mgmtFormatDisplayNumber(n, 0);
}

function mgmtPfCmpClass(good) {
  if (good == null) return "pf-cmp-na";
  if (good === 0) return "pf-cmp-flat";
  return good > 0 ? "pf-cmp-up" : "pf-cmp-down";
}

function normSpaces(s) {
  return String(s).replace(/\u00A0/g, " ").replace(/\u202F/g, " ");
}

/* rounding half-up */
assert(mgmtRoundDisplay(100.49, 0) === 100, "100.49→100");
assert(mgmtRoundDisplay(100.50, 0) === 101, "100.50→101");
assert(mgmtRoundDisplay(-100.50, 0) === -101, "−100.50→−101");
assert(mgmtRoundDisplay(16318.08, 0) === 16318, "16318.08");
assert(mgmtRoundDisplay(2974418.60, 0) === 2974419, "2974418.60");
assert(mgmtRoundDisplay(3162565.55, 0) === 3162566, "3162565.55");
assert(mgmtRoundDisplay(-21038.60, 0) === -21039, "−21038.60");

assert(normSpaces(mgmtPfFormatValue({ unit: "money" }, 16318.08)) === "16 318 \u20BD", "money int");
assert(normSpaces(mgmtPfFormatValue({ unit: "money" }, -21038.60)) === "\u221221 039 \u20BD", "money neg");
assert(mgmtPfFormatValue({ unit: "number" }, 100.49) === "100", "number round");
assert(mgmtPfFormatValue({ unit: "number" }, 100.50) === "101", "number .5 up");
assert(mgmtPfFormatValue({ unit: "number" }, -100.50) === "\u2212101", "number neg .5");
assert(mgmtPfFormatValue({ unit: "people" }, 12.5) === "12,5", "FTE frac");
assert(mgmtPfFormatValue({ unit: "percent" }, 103.85) === "103,85%", "pct 2");
assert(mgmtPfFormatValue({ unit: "days" }, 14.25) === "14,25", "days frac");
assert(mgmtPfFormatValue({ unit: "number", name: "Оборачиваемость Запасов в днях ОПТ/СКЛАД" }, 18.7) === "18,7", "turnover frac");
assert(mgmtPfFormatValue({ unit: "money" }, null) === "—", "null");
assert(mgmtPfFormatValue({ unit: "money" }, "") === "—", "empty");

assert(mgmtPfCmpClass(null) === "pf-cmp-na", "cmp na");
assert(mgmtPfCmpClass(0) === "pf-cmp-flat", "cmp flat");
assert(mgmtPfCmpClass(true) === "pf-cmp-up", "cmp up");
assert(mgmtPfCmpClass(false) === "pf-cmp-down", "cmp down");

console.log("OK wt_spu_pf_table_display_harness");
