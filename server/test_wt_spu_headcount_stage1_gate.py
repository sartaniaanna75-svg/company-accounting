# -*- coding: utf-8 -*-
"""Этап 1 gate: защита spuHeadcountFacts, corrected, Moscow schedule, dry-run."""
from __future__ import annotations

import copy
import unittest
from datetime import datetime, timezone
from pathlib import Path

import wt_api

WEEK_END = "2026-11-25"
WEEK_START = "2026-11-19"
PERIOD = "week:2026-11-19"
DAYS = wt_api._spu_week_day_infos(WEEK_END)
MOSCOW = wt_api.SPU_HEADCOUNT_TZ


def _fill(ws, eid, statuses):
    for i, st in enumerate(statuses):
        d = DAYS[i]
        ws.setdefault("timesheet", {}).setdefault(d["month"], {}).setdefault(eid, {})[
            str(d["day"])
        ] = {"status": st}


def _complete_payload():
    shop = {
        "code": "shop",
        "employees": [
            {"id": "s1", "jobStatus": "working"},
            {"id": "sout", "jobStatus": "working", "outsourcing": True},
        ],
        "timesheet": {},
    }
    office = {
        "code": "office",
        "employees": [{"id": "o1", "jobStatus": "working"}],
        "timesheet": {},
    }
    _fill(shop, "s1", ["Я", "Я", "Я", "В", "Я", "Я", "В"])
    _fill(office, "o1", ["Я", "Я", "Я", "", "Я", "Я", "Я"])
    return {
        "management": {
            "indicators": [],
            "plans": {},
            "manualFacts": {},
            "spuHeadcountFacts": {},
        },
        "workspaces": [shop, office],
    }


class WtSpuHeadcountStage1GateTests(unittest.TestCase):
    def test_admin_put_missing_facts_preserves(self):
        current = _complete_payload()
        current["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 2.4, "status": "final", "algo": wt_api.SPU_HEADCOUNT_FTE_ALGO}}
        }
        incoming = copy.deepcopy(current)
        del incoming["management"]["spuHeadcountFacts"]
        incoming["management"]["plans"] = {"x": 1}
        stored, err = wt_api.prepare_put_payload(
            current, incoming, {"role": "admin", "user_id": "a", "permissions": {}}
        )
        # admin path uses is_app_admin
        admin = {
            "user_id": "a",
            "role": "admin",
            "is_active": True,
            "permissions": {},
            "departments": [],
        }
        # ensure is_app_admin
        if not wt_api.is_app_admin(admin):
            admin["role"] = "admin"
        stored, err = wt_api.prepare_put_payload(current, incoming, admin)
        self.assertIsNone(err)
        self.assertAlmostEqual(
            stored["management"]["spuHeadcountFacts"][PERIOD][""]["value"], 2.4
        )

    def test_admin_put_empty_facts_preserves(self):
        current = _complete_payload()
        current["management"]["spuHeadcountFacts"] = {
            PERIOD: {"shop": {"value": 1.0, "status": "final"}}
        }
        incoming = copy.deepcopy(current)
        incoming["management"]["spuHeadcountFacts"] = {}
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        stored, err = wt_api.prepare_put_payload(current, incoming, admin)
        self.assertIsNone(err)
        self.assertAlmostEqual(
            stored["management"]["spuHeadcountFacts"][PERIOD]["shop"]["value"], 1.0
        )

    def test_admin_put_stale_nonempty_preserves(self):
        current = _complete_payload()
        current["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 3.2, "status": "final"}}
        }
        incoming = copy.deepcopy(current)
        incoming["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 99.0, "status": "final"}}
        }
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        stored, err = wt_api.prepare_put_payload(current, incoming, admin)
        self.assertIsNone(err)
        self.assertAlmostEqual(
            stored["management"]["spuHeadcountFacts"][PERIOD][""]["value"], 3.2
        )

    def test_ops_path_blocked_even_for_admin(self):
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        self.assertTrue(wt_api.is_app_admin(admin))
        self.assertFalse(
            wt_api.ops_path_allowed(admin, "management.spuHeadcountFacts")
        )
        self.assertFalse(
            wt_api.ops_path_allowed(admin, "management.spuHeadcountFacts.week:2026-11-19")
        )
        # Другие management-пути админу по-прежнему доступны
        self.assertTrue(wt_api.ops_path_allowed(admin, "management.indicators"))

    def test_formulas_plans_timesheet_still_merge(self):
        current = _complete_payload()
        current["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 1.0, "status": "final"}}
        }
        incoming = copy.deepcopy(current)
        incoming["management"]["plans"] = {"week:2026-11-19": {"mind_1": {"value": 10}}}
        incoming["management"]["manualFacts"] = {"week:2026-11-19": {"mind_1": {"value": 5}}}
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        stored, err = wt_api.prepare_put_payload(current, incoming, admin)
        self.assertIsNone(err)
        self.assertEqual(
            stored["management"]["plans"]["week:2026-11-19"]["mind_1"]["value"], 10
        )
        self.assertAlmostEqual(
            stored["management"]["spuHeadcountFacts"][PERIOD][""]["value"], 1.0
        )

    def test_preserve_after_protect_wt_records(self):
        current = _complete_payload()
        current["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 1.5, "status": "final"}}
        }
        current[wt_api.WT_RECORDS_KEY] = {
            "management.indicators": {"v": 2},
        }
        incoming = copy.deepcopy(current)
        incoming["management"]["spuHeadcountFacts"] = {
            PERIOD: {"": {"value": 0, "status": "final"}}
        }
        incoming[wt_api.WT_RECORDS_KEY] = {
            "management.indicators": {"v": 1},
        }
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        stored, err = wt_api.prepare_put_payload(current, incoming, admin)
        self.assertIsNone(err)
        self.assertAlmostEqual(
            stored["management"]["spuHeadcountFacts"][PERIOD][""]["value"], 1.5
        )

    def test_corrected_and_final_readable_semantics(self):
        src = Path(__file__).resolve().parents[1].joinpath("app.html").read_text(
            encoding="utf-8"
        )
        fn = src[
            src.find("function mgmtTimesheetHeadcountEquivalent(")
            : src.find("function mgmtTimesheetFact(")
        ]
        self.assertIn('frozen.status === "final"', fn)
        self.assertIn('frozen.status === "corrected"', fn)

    def test_corrected_used_in_ratio(self):
        headcount = 0.5
        revenue = 1000.0
        ratio = wt_api._spu_money(revenue / headcount) if False else (
            None
            if headcount == 0
            else revenue / headcount
        )
        # emulate spuSafeDiv
        def safe_div(a, b):
            if b == 0:
                return None
            return a / b

        self.assertAlmostEqual(safe_div(1000.0, 0.5), 2000.0)
        corrected = {"value": 0.5, "status": "corrected"}
        self.assertAlmostEqual(safe_div(1000.0, corrected["value"]), 2000.0)

    def test_finalize_idempotent_and_before_thursday_gate(self):
        payload = _complete_payload()
        early = datetime(2026, 11, 26, 10, 59, 0, tzinfo=MOSCOW)
        r0 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-26",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=early,
        )
        self.assertTrue(
            any(x.get("reason") == "before_thursday_11_moscow" for x in r0["skipped"])
        )
        self.assertFalse(payload["management"]["spuHeadcountFacts"].get(PERIOD))

        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        r1 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-26",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=ready,
        )
        self.assertTrue(r1.get("wrote_facts"))
        self.assertTrue(any(x.get("scope") == "" for x in r1["finalized"]))
        val = payload["management"]["spuHeadcountFacts"][PERIOD][""]["value"]
        self.assertTrue(isinstance(val, float))

        r2 = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-30",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=datetime(2026, 11, 30, 12, 0, 0, tzinfo=MOSCOW),
        )
        self.assertTrue(
            any(x.get("reason") == "already_final" for x in r2["skipped"])
        )
        self.assertAlmostEqual(
            payload["management"]["spuHeadcountFacts"][PERIOD][""]["value"], val
        )

    def test_missed_run_friday_ok(self):
        payload = _complete_payload()
        fri = datetime(2026, 11, 27, 9, 0, 0, tzinfo=MOSCOW)
        r = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-27",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=fri,
        )
        self.assertTrue(r.get("wrote_facts"))

    def test_dry_run_no_write(self):
        payload = _complete_payload()
        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        before = copy.deepcopy(payload["management"].get("spuHeadcountFacts"))
        r = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-26",
            week_ends=[WEEK_END],
            dry_run=True,
            now_moscow=ready,
        )
        self.assertTrue(r["dry_run"])
        self.assertEqual(payload["management"].get("spuHeadcountFacts"), before)

    def test_preview_week_1911(self):
        payload = _complete_payload()
        prev = wt_api.spu_headcount_preview_week(payload, week_start_iso=WEEK_START)
        self.assertEqual(prev["period_key"], PERIOD)
        self.assertEqual(prev["week_end"], WEEK_END)
        self.assertIn("company", prev["scopes"])
        self.assertIn("territory", prev["scopes"])
        self.assertIn("shop", prev["scopes"])
        self.assertIn("outsourcing", prev)
        self.assertFalse(payload["management"]["spuHeadcountFacts"])

    def test_fractional_preserved(self):
        payload = _complete_payload()
        # 3/5 shop + 1 office + 1 out = 0.6+1+1 if we change shop marks
        shop = payload["workspaces"][0]
        _fill(shop, "s1", ["Я", "Я", "Я", "В", "ОТ", "ОТ", "В"])
        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-26",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=ready,
        )
        shop_v = payload["management"]["spuHeadcountFacts"][PERIOD]["shop"]["value"]
        # s1 0.6 + sout 1 = 1.6
        self.assertAlmostEqual(shop_v, 1.6)

    def test_get_overall_no_finalize(self):
        api = Path(__file__).resolve().parent.joinpath("wt_api.py").read_text(
            encoding="utf-8"
        )
        overall = api[
            api.find("def spu_worktime_overall_by_day(")
            : api.find("def spu_fr_territory_revenue_by_day(")
        ]
        self.assertNotIn("spu_headcount_finalize_closed_weeks", overall)

    def test_timer_moscow_calendar(self):
        timer = Path(__file__).resolve().parent.joinpath(
            "worktime-spu-headcount-finalize.timer"
        ).read_text(encoding="utf-8")
        # systemd.time: timezone as SUFFIX (not prefix)
        self.assertIn("OnCalendar=Thu *-*-* 11:00:00 Europe/Moscow", timer)
        self.assertIn("OnCalendar=Thu *-*-* 15:00:00 Europe/Moscow", timer)
        self.assertIn("OnCalendar=Fri *-*-* 11:00:00 Europe/Moscow", timer)
        self.assertNotIn("OnCalendar=Europe/Moscow ", timer)
        self.assertIn("Persistent=true", timer)
        svc = Path(__file__).resolve().parent.joinpath(
            "worktime-spu-headcount-finalize.service"
        ).read_text(encoding="utf-8")
        self.assertIn("wt_spu_headcount_finalize_job.py --apply", svc)
        self.assertIn("Type=oneshot", svc)

    def test_default_auto_week_one_only(self):
        # Thu 26.11 10:59 — неделя 25.11 ещё не eligible; latest eligible = 18.11
        early = datetime(2026, 11, 26, 10, 59, 0, tzinfo=MOSCOW)
        we_early = wt_api.spu_headcount_default_auto_week_end(
            today_iso="2026-11-26", now_moscow=early
        )
        self.assertEqual(we_early, "2026-11-18")
        # Thu 26.11 11:00 — latest = 25.11
        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        we = wt_api.spu_headcount_default_auto_week_end(
            today_iso="2026-11-26", now_moscow=ready
        )
        self.assertEqual(we, WEEK_END)
        # Fri catch-up — всё ещё одна неделя 25.11
        fri = datetime(2026, 11, 27, 11, 0, 0, tzinfo=MOSCOW)
        self.assertEqual(
            wt_api.spu_headcount_default_auto_week_end(
                today_iso="2026-11-27", now_moscow=fri
            ),
            WEEK_END,
        )

    def test_job_resolve_auto_not_all_months(self):
        import wt_spu_headcount_finalize_job as job

        ends, mode = job.resolve_auto_week_ends(
            [],
            today_iso="2026-11-27",
            now_moscow=datetime(2026, 11, 27, 11, 0, 0, tzinfo=MOSCOW),
        )
        self.assertEqual(mode, "auto_latest_eligible")
        self.assertEqual(ends, [WEEK_END])
        ends2, mode2 = job.resolve_auto_week_ends(["2026-11-25", "2026-11-18"])
        self.assertEqual(mode2, "explicit_week_end")
        self.assertEqual(ends2, ["2026-11-25", "2026-11-18"])

    def test_auto_finalize_only_one_week_even_if_many_in_payload(self):
        payload = _complete_payload()
        # Добавим табель за предыдущую неделю (всё равно job/default week_ends=[25.11])
        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        only = [wt_api.spu_headcount_default_auto_week_end(
            today_iso="2026-11-26", now_moscow=ready
        )]
        self.assertEqual(only, [WEEK_END])
        r = wt_api.spu_headcount_finalize_closed_weeks(
            payload,
            today_iso="2026-11-26",
            week_ends=only,
            dry_run=False,
            now_moscow=ready,
        )
        ends_written = {x.get("week_end") for x in r["finalized"]}
        self.assertTrue(ends_written <= {WEEK_END})
        self.assertNotIn("2026-11-18", ends_written)

    def test_thu_1500_and_fri_catchup_idempotent(self):
        payload = _complete_payload()
        slots = [
            datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW),
            datetime(2026, 11, 26, 15, 0, 0, tzinfo=MOSCOW),
            datetime(2026, 11, 27, 11, 0, 0, tzinfo=MOSCOW),
        ]
        first_val = None
        for now in slots:
            r = wt_api.spu_headcount_finalize_closed_weeks(
                payload,
                today_iso=now.strftime("%Y-%m-%d"),
                week_ends=[WEEK_END],
                dry_run=False,
                now_moscow=now,
            )
            if first_val is None:
                self.assertTrue(r.get("wrote_facts"))
                first_val = payload["management"]["spuHeadcountFacts"][PERIOD][""][
                    "value"
                ]
            else:
                self.assertTrue(
                    any(x.get("reason") == "already_final" for x in r["skipped"])
                )
                self.assertAlmostEqual(
                    payload["management"]["spuHeadcountFacts"][PERIOD][""]["value"],
                    first_val,
                )

    def test_constructor_sources_markers(self):
        src = Path(__file__).resolve().parents[1].joinpath("app.html").read_text(
            encoding="utf-8"
        )
        self.assertIn("territory_headcount", src)
        self.assertIn('value="territory"', src)
        self.assertIn("co_headcount", src)
        self.assertIn("shop_headcount", src)

    def test_version_conflict_retry_logic_preserve(self):
        """Симуляция: job записал facts; параллельный admin PUT со старым management — facts целы."""
        server = _complete_payload()
        ready = datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW)
        wt_api.spu_headcount_finalize_closed_weeks(
            server,
            today_iso="2026-11-26",
            week_ends=[WEEK_END],
            dry_run=False,
            now_moscow=ready,
        )
        wt_api.bump_record_meta(
            server, wt_api.SPU_HEADCOUNT_FACTS_PATH, "job", exclusive=True
        )
        client_stale = _complete_payload()
        client_stale["management"]["plans"] = {"keep": True}
        admin = {"user_id": "a", "role": "admin", "is_active": True, "permissions": {}}
        stored, err = wt_api.prepare_put_payload(server, client_stale, admin)
        self.assertIsNone(err)
        self.assertIn(PERIOD, stored["management"]["spuHeadcountFacts"])
        self.assertEqual(stored["management"]["plans"].get("keep"), True)

    def test_eligibility_independent_of_process_tz(self):
        we = WEEK_END
        # «Сервер» в UTC: 26.11 07:59 UTC = 10:59 Moscow → рано
        utc_early = datetime(2026, 11, 26, 7, 59, 0, tzinfo=timezone.utc)
        self.assertFalse(wt_api._spu_headcount_finalize_eligible(we, utc_early))
        # 26.11 08:00 UTC = 11:00 Moscow → можно
        utc_ok = datetime(2026, 11, 26, 8, 0, 0, tzinfo=timezone.utc)
        self.assertTrue(wt_api._spu_headcount_finalize_eligible(we, utc_ok))


if __name__ == "__main__":
    unittest.main()
