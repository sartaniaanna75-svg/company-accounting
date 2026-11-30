# -*- coding: utf-8 -*-
"""
Серверный oneshot-job автофиксации FTE-численности СПУ.

По умолчанию обрабатывает ТОЛЬКО последнюю завершённую отчётную неделю,
для которой уже наступил четверг 11:00 Europe/Moscow.
Не сканирует все месяцы табеля.

Историческая неделя — только явно:
  --week-end YYYY-MM-DD   (среда; после согласования собственником)

Timer: Thu 11:00 + catch-up Thu 15:00 / Fri 11:00 Europe/Moscow.
Не включать на рабочем сервере без согласования.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path
from typing import Any

import wt_api


def _log(msg: str, *, err: bool = False) -> None:
    stream = sys.stderr if err else sys.stdout
    print(msg, file=stream, flush=True)


def resolve_auto_week_ends(
    explicit: list[str],
    *,
    today_iso: str | None = None,
    now_moscow=None,
) -> tuple[list[str], str]:
    """
    explicit непустой → только указанные среды (восстановление по согласованию).
    иначе → 0..1 неделя: spu_headcount_default_auto_week_end.
    """
    cleaned = [str(x).strip()[:10] for x in (explicit or []) if str(x).strip()]
    if cleaned:
        return cleaned, "explicit_week_end"
    we = wt_api.spu_headcount_default_auto_week_end(
        today_iso=today_iso, now_moscow=now_moscow
    )
    if we:
        return [we], "auto_latest_eligible"
    return [], "no_eligible_week"


def run_preview(payload: dict, week_start: str) -> dict[str, Any]:
    return wt_api.spu_headcount_preview_week(payload, week_start_iso=week_start)


def run_finalize_on_payload(
    payload: dict,
    *,
    dry_run: bool,
    week_ends: list[str],
) -> dict[str, Any]:
    return wt_api.spu_headcount_finalize_closed_weeks(
        payload,
        week_ends=week_ends,
        dry_run=dry_run,
    )


def run_db_job(
    *,
    dry_run: bool,
    week_ends: list[str],
    max_retries: int = 5,
) -> dict[str, Any]:
    last_report: dict[str, Any] = {}
    for attempt in range(1, max_retries + 1):
        conn = wt_api.connect()
        try:
            cur = conn.cursor()
            state = wt_api.fetch_state(cur)
            payload = state.get("payload")
            if not isinstance(payload, dict):
                return {"ok": False, "reason": "empty_payload", "attempt": attempt}
            expected = int(state.get("version") or 0)
            work = wt_api._clone(payload)
            report = run_finalize_on_payload(
                work, dry_run=dry_run, week_ends=week_ends
            )
            last_report = dict(report)
            last_report["attempt"] = attempt
            last_report["expected_version"] = expected
            last_report["week_ends"] = list(week_ends)
            if dry_run:
                last_report["ok"] = not report.get("errors")
                last_report["persisted"] = False
                return last_report
            if not report.get("wrote_facts"):
                last_report["ok"] = not report.get("errors")
                last_report["persisted"] = False
                last_report["note"] = "nothing_to_write"
                return last_report
            work = wt_api.bump_record_meta(
                work,
                wt_api.SPU_HEADCOUNT_FACTS_PATH,
                "spu_headcount_job",
                exclusive=True,
            )
            row = wt_api.persist_payload(cur, work, expected, "spu_headcount_job")
            if row:
                conn.commit()
                last_report["ok"] = True
                last_report["persisted"] = True
                if isinstance(row, dict):
                    last_report["new_version"] = int(row.get("version") or 0)
                else:
                    last_report["new_version"] = int(row[0])
                return last_report
            conn.rollback()
            last_report["ok"] = False
            last_report["reason"] = "version_conflict"
            _log(
                "spu_headcount_job: version_conflict attempt=%s" % attempt,
                err=True,
            )
        except Exception as exc:  # noqa: BLE001
            try:
                conn.rollback()
            except Exception:
                pass
            last_report = {
                "ok": False,
                "reason": "save_error",
                "error": str(exc),
                "attempt": attempt,
                "week_ends": list(week_ends),
            }
            _log("spu_headcount_job: save_error %s" % exc, err=True)
        finally:
            try:
                conn.close()
            except Exception:
                pass
        time.sleep(0.15 * attempt)
    last_report["ok"] = False
    if "reason" not in last_report:
        last_report["reason"] = "version_conflict_exhausted"
    _log(
        "spu_headcount_job: FAILED %s" % last_report.get("reason"),
        err=True,
    )
    return last_report


def _report_exit_code(report: dict[str, Any]) -> int:
    if report.get("errors"):
        return 1
    if report.get("ok") is False and report.get("reason") in (
        "save_error",
        "version_conflict",
        "version_conflict_exhausted",
        "empty_payload",
    ):
        return 1
    # incomplete / already_final / no_eligible — не авария; видно в journal JSON + stderr note
    incomplete = [
        x
        for x in (report.get("skipped") or [])
        if x.get("reason") == "incomplete_timesheet"
    ]
    if incomplete and not report.get("wrote_facts") and not report.get("dry_run"):
        _log(
            "spu_headcount_job: incomplete_timesheet scopes=%s (catch-up may retry)"
            % [x.get("scope") for x in incomplete],
            err=True,
        )
    return 0


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="SPU headcount finalize job")
    p.add_argument("--dry-run", action="store_true", help="Не писать")
    p.add_argument("--apply", action="store_true", help="Записать (БД или --out)")
    p.add_argument("--payload", default="", help="Локальный JSON вместо БД")
    p.add_argument("--out", default="", help="Файл результата при --payload --apply")
    p.add_argument(
        "--week-end",
        action="append",
        default=[],
        help="Явная среда недели (восстановление после согласования; не default auto)",
    )
    p.add_argument(
        "--preview-week",
        default="",
        help="Предпросмотр недели (четверг ISO), без записи",
    )
    args = p.parse_args(argv)

    week_ends, mode = resolve_auto_week_ends(args.week_end)
    if args.preview_week:
        if args.payload:
            data = json.loads(Path(args.payload).read_text(encoding="utf-8"))
        else:
            conn = wt_api.connect()
            try:
                state = wt_api.fetch_state(conn.cursor())
                data = (
                    state.get("payload")
                    if isinstance(state.get("payload"), dict)
                    else {}
                )
            finally:
                conn.close()
        prev = run_preview(data if isinstance(data, dict) else {}, args.preview_week)
        print(json.dumps(prev, ensure_ascii=False, indent=2))
        return 0

    if not week_ends:
        report = {
            "ok": True,
            "note": "no_eligible_week",
            "mode": mode,
            "week_ends": [],
            "finalized": [],
            "skipped": [],
            "errors": [],
            "wrote_facts": False,
            "persisted": False,
        }
        print(json.dumps(report, ensure_ascii=False, indent=2))
        _log("spu_headcount_job: no_eligible_week", err=True)
        return 0

    if args.payload:
        data = json.loads(Path(args.payload).read_text(encoding="utf-8"))
        report = run_finalize_on_payload(
            data, dry_run=not args.apply, week_ends=week_ends
        )
        report["mode"] = mode
        report["week_ends"] = list(week_ends)
        if args.apply and report.get("wrote_facts"):
            data = wt_api.bump_record_meta(
                data,
                wt_api.SPU_HEADCOUNT_FACTS_PATH,
                "spu_headcount_job",
                exclusive=True,
            )
            if args.out:
                Path(args.out).write_text(
                    json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
                )
            report["persisted"] = bool(args.out)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return _report_exit_code(report)

    if not args.apply:
        args.dry_run = True
    report = run_db_job(dry_run=not args.apply, week_ends=week_ends)
    report["mode"] = mode
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return _report_exit_code(report)


if __name__ == "__main__":
    sys.exit(main())
