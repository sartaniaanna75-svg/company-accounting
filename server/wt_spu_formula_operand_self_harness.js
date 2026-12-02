/**
 * Operand picker: self only when week_offset === -1 (prev week fact/plan).
 * Mirrors spuFormulaOperandIndicators allowSelf + changeKind clear.
 */
"use strict";

function assert(c, m) {
  if (!c) throw new Error(m || "assert failed");
}

function operandIndicators(list, selfId, opts) {
  const allowSelf = !!(opts && opts.allowSelf);
  return (list || []).filter(function (x) {
    if (!x || !x.indicator_id || x.is_deleted) return false;
    if (selfId && x.indicator_id === selfId && !allowSelf) return false;
    return x.is_active !== false;
  });
}

function changeKindClearSelf(tok, kindKey, selfId) {
  // kindKey: ind_fact_0 | ind_fact_m1 | ind_plan_0 | ind_plan_m1
  const m1 = kindKey === "ind_fact_m1" || kindKey === "ind_plan_m1";
  const value_kind = kindKey.indexOf("plan") >= 0 ? "plan" : "fact";
  const week_offset = m1 ? -1 : 0;
  let id = tok && tok.id ? String(tok.id) : "";
  if (week_offset !== -1 && selfId && id === selfId) id = "";
  return { t: "ind", id: id, value_kind: value_kind, week_offset: week_offset };
}

const inds = [
  { indicator_id: "mind_082", name: "Акция", is_active: true },
  { indicator_id: "mind_099", name: "Другой", is_active: true }
];
const selfId = "mind_082";

const cur = operandIndicators(inds, selfId, { allowSelf: false });
assert(cur.length === 1 && cur[0].indicator_id === "mind_099", "current week excludes self");

const prev = operandIndicators(inds, selfId, { allowSelf: true });
assert(prev.length === 2, "prev week includes self");
assert(prev.some(function (x) { return x.indicator_id === "mind_082"; }), "mind_082 in prev list");

const kept = changeKindClearSelf(
  { id: "mind_082", value_kind: "fact", week_offset: -1 },
  "ind_fact_m1",
  selfId
);
assert(kept.id === "mind_082" && kept.week_offset === -1, "keep self on m1");

const cleared = changeKindClearSelf(
  { id: "mind_082", value_kind: "fact", week_offset: -1 },
  "ind_fact_0",
  selfId
);
assert(cleared.id === "" && cleared.week_offset === 0, "clear self when switching to current week");

console.log("wt_spu_formula_operand_self_harness: OK");
