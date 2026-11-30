# -*- coding: utf-8 -*-
"""
Локальный запуск автофиксации FTE-численности СПУ (изолированная среда).

Не подключает Timeweb/прод. По умолчанию dry-run.
Не вызывать из GET/read.

Примеры:
  python wt_spu_headcount_finalize_local.py --payload sample.json --today 2026-11-30
  python wt_spu_headcount_finalize_local.py --payload sample.json --today 2026-11-30 --apply --out out.json
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import wt_api


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="SPU headcount FTE auto-finalize (local)")
    p.add_argument("--payload", required=True, help="JSON payload file")
    p.add_argument("--today", default=None, help="YYYY-MM-DD (closed if week_end < today)")
    p.add_argument("--week-end", action="append", default=[], help="Limit to week end ISO (repeatable)")
    p.add_argument("--apply", action="store_true", help="Write spuHeadcountFacts into payload")
    p.add_argument("--out", default="", help="Write updated payload JSON (with --apply)")
    p.add_argument(
        "--preview-week",
        default="",
        help="Предпросмотр одной недели (четверг ISO), без записи",
    )
    p.add_argument(
        "--skip-schedule-gate",
        action="store_true",
        help="Только для локальных тестов: без gate четверг 11:00 Moscow",
    )
    args = p.parse_args(argv)

    path = Path(args.payload)
    data = json.loads(path.read_text(encoding="utf-8"))
    if args.preview_week:
        prev = wt_api.spu_headcount_preview_week(data, week_start_iso=args.preview_week)
        print(json.dumps(prev, ensure_ascii=False, indent=2))
        return 0
    week_ends = args.week_end or None
    report = wt_api.spu_headcount_finalize_closed_weeks(
        data,
        today_iso=args.today,
        week_ends=week_ends,
        dry_run=not args.apply,
        skip_schedule_gate=bool(args.skip_schedule_gate),
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    if args.apply and args.out:
        Path(args.out).write_text(
            json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8"
        )
    return 0 if not report.get("errors") else 1


if __name__ == "__main__":
    sys.exit(main())
