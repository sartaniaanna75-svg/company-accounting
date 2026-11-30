# -*- coding: utf-8 -*-
"""Синтетические тесты FTE-численности СПУ и автофиксации (без БД)."""
from __future__ import annotations

import copy
import unittest

import wt_api


WEEK_END = "2026-11-25"  # ср
WEEK_START = "2026-11-19"  # чт
PERIOD = "week:2026-11-19"
DAYS = wt_api._spu_week_day_infos(WEEK_END)


def _pat(statuses):
    """statuses: 7 значений чт…ср."""
    out = {}
    for i, st in enumerate(statuses):
        d = DAYS[i]
        out.setdefault(d["month"], {}).setdefault("e1", {})[str(d["day"])] = {"status": st}
    return out


class WtSpuHeadcountFteUnitTests(unittest.TestCase):
    def test_share_matrix(self):
        ws = {"employees": [{"id": "e1", "jobStatus": "working"}], "timesheet": {}}
        ws["timesheet"] = _pat(["Я", "Я", "Я", "В", "ОТ", "ОТ", "В"])
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, ws["employees"][0], "shop", DAYS), 0.6)

        ws["timesheet"] = _pat(["Я", "Я", "Я", "", "ОТ", "ОТ", "ОТ"])
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, ws["employees"][0], "office", DAYS), 0.5)

        ws["timesheet"] = _pat(["Я", "Я", "Я", "В", "ОТ", "Я", "В"])
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, ws["employees"][0], "shop", DAYS), 0.8)

        ws["timesheet"] = _pat(["В", "В", "Я", "В", "Я", "В", "В"])
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, ws["employees"][0], "shop", DAYS), 1.0)

        ws["timesheet"] = _pat(["О", "О", "О", "В", "О", "О", "В"])
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, ws["employees"][0], "shop", DAYS), 1.0)

    def test_fire_keeps_full_denominator(self):
        emp = {"id": "e1", "jobStatus": "fired", "fired_on": "2026-11-23"}
        ws = {"employees": [emp], "timesheet": _pat(["Я", "Я", "Я", "", "Я", "Я", "Я"])}
        self.assertAlmostEqual(wt_api._spu_fte_share(ws, emp, "office", DAYS), 0.5)

    def test_outsourcing_and_scopes(self):
        payload = {
            "workspaces": [
                {
                    "code": "shop",
                    "employees": [
                        {"id": "s1", "jobStatus": "working"},
                        {"id": "dup", "jobStatus": "working"},
                    ],
                    "timesheet": {},
                },
                {
                    "code": "office",
                    "employees": [
                        {"id": "dup", "jobStatus": "working"},
                        {"id": "out", "jobStatus": "working", "outsourcing": True},
                    ],
                    "timesheet": {},
                },
            ]
        }
        # fill complete weeks for staff
        for code, eid, pat in (
            ("shop", "s1", ["Я", "Я", "Я", "В", "Я", "Я", "В"]),
            ("shop", "dup", ["Я", "Я", "Я", "В", "Я", "Я", "В"]),
            ("office", "dup", ["Я", "Я", "Я", "", "Я", "Я", "Я"]),
        ):
            ws = next(w for w in payload["workspaces"] if w["code"] == code)
            for i, st in enumerate(pat):
                d = DAYS[i]
                ws["timesheet"].setdefault(d["month"], {}).setdefault(eid, {})[str(d["day"])] = {
                    "status": st
                }

        live = wt_api._spu_build_headcount_fte_by_week(payload, [WEEK_END])
        self.assertAlmostEqual(live["shop"][WEEK_END], 2.0)
        self.assertAlmostEqual(live["office"][WEEK_END], 2.0)  # dup + out
        self.assertAlmostEqual(live["territory"][WEEK_END], 2.0)  # dup + out (shop excluded)
        self.assertAlmostEqual(live[""][WEEK_END], 3.0)  # s1 + dup + out

    def test_finalize_incomplete_then_complete(self):
        payload = {
            "management": {},
            "workspaces": [
                {
                    "code": "shop",
                    "employees": [{"id": "e1", "jobStatus": "working"}],
                    "timesheet": {},
                }
            ],
        }
        ws = payload["workspaces"][0]
        # incomplete: empty Sat
        for i, st in enumerate(["Я", "Я", "Я", "В", "Я", "", "В"]):
            d = DAYS[i]
            ws["timesheet"].setdefault(d["month"], {}).setdefault("e1", {})[str(d["day"])] = {
                "status": st
            }

        r1 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-30",
            week_ends=[WEEK_END],
            dry_run=False,
            skip_schedule_gate=True,
        )
        shop_skips = [
            x for x in r1["skipped"] if x.get("scope") == "shop" and x.get("week_end") == WEEK_END
        ]
        self.assertTrue(any(x.get("reason") == "incomplete_timesheet" for x in shop_skips))
        self.assertNotIn(
            PERIOD,
            (payload.get("management") or {}).get("spuHeadcountFacts") or {},
        )

        # complete
        for i, st in enumerate(["Я", "Я", "Я", "В", "Я", "Я", "В"]):
            d = DAYS[i]
            ws["timesheet"][d["month"]]["e1"][str(d["day"])] = {"status": st}

        r2 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-30",
            week_ends=[WEEK_END],
            dry_run=False,
            skip_schedule_gate=True,
        )
        fin = [x for x in r2["finalized"] if x.get("scope") == "shop"]
        self.assertEqual(len(fin), 1)
        self.assertAlmostEqual(fin[0]["value"], 1.0)
        rec = payload["management"]["spuHeadcountFacts"][PERIOD]["shop"]
        self.assertEqual(rec["status"], "final")
        self.assertEqual(rec["algo"], wt_api.SPU_HEADCOUNT_FTE_ALGO)

        # idempotent re-run
        before = copy.deepcopy(payload["management"]["spuHeadcountFacts"])
        r3 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-30",
            week_ends=[WEEK_END],
            dry_run=False,
            skip_schedule_gate=True,
        )
        self.assertTrue(
            any(
                x.get("reason") == "already_final" and x.get("scope") == "shop"
                for x in r3["skipped"]
            )
        )
        self.assertEqual(payload["management"]["spuHeadcountFacts"], before)

    def test_finalize_not_on_open_week(self):
        payload = {
            "management": {},
            "workspaces": [
                {
                    "code": "shop",
                    "employees": [{"id": "e1", "jobStatus": "working"}],
                    "timesheet": {},
                }
            ],
        }
        ws = payload["workspaces"][0]
        for i, st in enumerate(["Я", "Я", "Я", "В", "Я", "Я", "В"]):
            d = DAYS[i]
            ws["timesheet"].setdefault(d["month"], {}).setdefault("e1", {})[str(d["day"])] = {
                "status": st
            }
        r = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-25",
            week_ends=[WEEK_END],
            dry_run=False,
            skip_schedule_gate=True,
        )
        self.assertTrue(any(x.get("reason") == "open_week" for x in r["skipped"]))
        self.assertFalse((payload.get("management") or {}).get("spuHeadcountFacts"))

    def test_correction_audit(self):
        payload = {
            "management": {
                "spuHeadcountFacts": {
                    PERIOD: {
                        "shop": {
                            "value": 1.0,
                            "status": "final",
                            "algo": wt_api.SPU_HEADCOUNT_FTE_ALGO,
                            "week_start": WEEK_START,
                            "week_end": WEEK_END,
                        }
                    }
                }
            }
        }
        out = wt_api.spu_headcount_correct_fact(
            payload,
            period_key=PERIOD,
            scope="shop",
            value=1.2,
            actor="owner",
            note="test",
        )
        self.assertTrue(out["ok"])
        rec = payload["management"]["spuHeadcountFacts"][PERIOD]["shop"]
        self.assertEqual(rec["status"], "corrected")
        self.assertAlmostEqual(rec["value"], 1.2)
        self.assertEqual(rec["audit"][0]["previous_value"], 1.0)

    def test_dry_run_preview_19_nov(self):
        payload = {
            "management": {},
            "workspaces": [
                {
                    "code": "shop",
                    "employees": [{"id": "e1", "jobStatus": "working"}],
                    "timesheet": {},
                }
            ],
        }
        ws = payload["workspaces"][0]
        for i, st in enumerate(["Я", "Я", "Я", "В", "Я", "Я", "В"]):
            d = DAYS[i]
            ws["timesheet"].setdefault(d["month"], {}).setdefault("e1", {})[str(d["day"])] = {
                "status": st
            }
        r = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-30",
            week_ends=[WEEK_END],
            dry_run=True,
            skip_schedule_gate=True,
        )
        self.assertTrue(r["dry_run"])
        self.assertTrue(any(x.get("scope") == "shop" for x in r["finalized"]))
        self.assertFalse((payload.get("management") or {}).get("spuHeadcountFacts"))

    def test_client_markers(self):
        from pathlib import Path

        src = Path(__file__).resolve().parents[1].joinpath("app.html").read_text(encoding="utf-8")
        self.assertIn("SPU_HEADCOUNT_FTE_ALGO", src)
        self.assertIn("function mgmtTimesheetHeadcountEquivalentLive(", src)
        self.assertIn("function mgmtSpuHeadcountTimesheetComplete(", src)
        self.assertIn("territory_headcount", src)
        self.assertIn("spuHeadcountFacts", src)
        hc_slice = src[
            src.find("function mgmtTimesheetHeadcountEquivalentLive(")
            : src.find("function mgmtTimesheetFact(")
        ]
        self.assertNotIn("Math.round(", hc_slice)
        api = Path(__file__).resolve().parent.joinpath("wt_api.py").read_text(encoding="utf-8")
        self.assertIn("def spu_headcount_finalize_closed_weeks(", api)
        self.assertIn('SPU_HEADCOUNT_FTE_ALGO = "fte_share_v2_2026_11"', api)
        # GET projection must not call finalize
        overall = api[api.find("def spu_worktime_overall_by_day("): api.find("def spu_fr_territory_revenue_by_day(")]
        self.assertNotIn("spu_headcount_finalize_closed_weeks", overall)


if __name__ == "__main__":
    unittest.main()
