# -*- coding: utf-8 -*-
"""Изолированные тесты in-container планировщика численности СПУ."""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock
from zoneinfo import ZoneInfo

import wt_spu_headcount_scheduler as sched

try:
    MOSCOW = ZoneInfo("Europe/Moscow")
except Exception:
    MOSCOW = timezone(timedelta(hours=3), name="Europe/Moscow")

ROOT = Path(__file__).resolve().parents[1]


class SchedulerSlotsTests(unittest.TestCase):
    def test_schedule_slots_thu_fri_moscow(self):
        self.assertEqual(
            sched.SCHEDULE_SLOTS,
            ((3, 11, 0), (3, 15, 0), (4, 11, 0)),
        )

    def test_due_after_thu_1100_includes_main(self):
        now = datetime(2026, 11, 26, 11, 0, 30, tzinfo=MOSCOW)
        keys = sched.due_slot_keys(now=now, completed=set(), lookback_days=3)
        self.assertIn("2026-11-26T11:00", keys)
        self.assertNotIn("2026-11-26T15:00", keys)

    def test_due_after_fri_includes_all_three(self):
        now = datetime(2026, 11, 27, 11, 5, 0, tzinfo=MOSCOW)
        keys = sched.due_slot_keys(now=now, completed=set(), lookback_days=3)
        self.assertEqual(
            [k for k in keys if k.startswith("2026-11-2")],
            ["2026-11-26T11:00", "2026-11-26T15:00", "2026-11-27T11:00"],
        )

    def test_completed_slots_not_redue(self):
        now = datetime(2026, 11, 27, 12, 0, 0, tzinfo=MOSCOW)
        done = {"2026-11-26T11:00", "2026-11-26T15:00", "2026-11-27T11:00"}
        self.assertEqual(
            sched.due_slot_keys(now=now, completed=done, lookback_days=3),
            [],
        )


class SchedulerProcessTests(unittest.TestCase):
    def test_process_due_runs_once_per_slot_and_persists(self):
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            state = td_path / "state.txt"
            lock = td_path / "lock.file"
            calls: list[int] = []

            def runner() -> int:
                calls.append(1)
                return 0

            now = datetime(2026, 11, 26, 11, 30, 0, tzinfo=MOSCOW)
            fired = sched.process_due(
                now=now,
                state_path=state,
                lock_path=lock,
                runner=runner,
                lookback_days=2,
            )
            self.assertEqual(fired, ["2026-11-26T11:00"])
            self.assertEqual(len(calls), 1)
            fired2 = sched.process_due(
                now=now,
                state_path=state,
                lock_path=lock,
                runner=runner,
                lookback_days=2,
            )
            self.assertEqual(fired2, [])
            self.assertEqual(len(calls), 1)

    def test_catchup_after_restart_missed_thu11(self):
        """Рестарт контейнера в пятницу: пустой state → due все пропущенные слоты."""
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            state = td_path / "state.txt"
            lock = td_path / "lock.file"
            calls: list[str] = []

            def runner() -> int:
                calls.append("run")
                return 0

            now = datetime(2026, 11, 27, 12, 0, 0, tzinfo=MOSCOW)
            fired = sched.process_due(
                now=now,
                state_path=state,
                lock_path=lock,
                runner=runner,
                lookback_days=3,
            )
            self.assertEqual(
                fired,
                ["2026-11-26T11:00", "2026-11-26T15:00", "2026-11-27T11:00"],
            )
            self.assertEqual(len(calls), 3)

    def test_lock_blocks_parallel_job(self):
        with tempfile.TemporaryDirectory() as td:
            lock_path = Path(td) / "lock.file"
            started = threading.Event()
            release = threading.Event()
            results: list[tuple[bool, int | None]] = []

            def long_runner() -> int:
                started.set()
                release.wait(timeout=5)
                return 0

            def holder():
                results.append(
                    sched.run_job_with_lock(lock_path, runner=long_runner)
                )

            t = threading.Thread(target=holder)
            t.start()
            self.assertTrue(started.wait(timeout=3))
            skipped = sched.run_job_with_lock(lock_path, runner=lambda: 0)
            self.assertEqual(skipped, (False, None))
            release.set()
            t.join(timeout=5)
            self.assertEqual(results[0], (True, 0))

    def test_scheduler_loop_survives_process_due_error(self):
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            with mock.patch.object(
                sched, "process_due", side_effect=RuntimeError("x")
            ):
                sched.scheduler_loop(
                    poll_sec=0.01,
                    state_path=td_path / "state.txt",
                    lock_path=td_path / "lock.file",
                    runner=lambda: 0,
                    now_fn=lambda: datetime(2026, 11, 26, 11, 0, 0, tzinfo=MOSCOW),
                    max_iterations=2,
                )

    def test_process_due_runner_exception_does_not_mark_slot(self):
        with tempfile.TemporaryDirectory() as td:
            td_path = Path(td)
            state = td_path / "state.txt"
            lock = td_path / "lock.file"

            def boom() -> int:
                raise RuntimeError("fail")

            now = datetime(2026, 11, 26, 11, 30, 0, tzinfo=MOSCOW)
            fired = sched.process_due(
                now=now,
                state_path=state,
                lock_path=lock,
                runner=boom,
                lookback_days=2,
            )
            self.assertEqual(fired, [])
            self.assertEqual(sched.load_completed(state), set())


class EntrypointDockerfileTests(unittest.TestCase):
    def test_dockerfile_keeps_gunicorn_and_entrypoint(self):
        df = (ROOT / "Dockerfile").read_text(encoding="utf-8")
        self.assertIn('ENTRYPOINT ["/app/server/wt_entrypoint.sh"]', df)
        self.assertIn(
            'CMD ["gunicorn", "--bind", "0.0.0.0:80", "--workers", "2"',
            df,
        )
        self.assertIn("wt_api:application", df)
        self.assertIn("WT_SPU_HEADCOUNT_SCHEDULER", df)

    def test_entrypoint_starts_scheduler_then_exec_cmd(self):
        sh = (ROOT / "server" / "wt_entrypoint.sh").read_text(encoding="utf-8")
        self.assertIn("wt_spu_headcount_scheduler.py", sh)
        self.assertIn("WT_SPU_HEADCOUNT_SCHEDULER", sh)
        self.assertIn('exec "$@"', sh)
        self.assertIn("|| true", sh)

    def test_scheduler_invokes_existing_job_script(self):
        self.assertEqual(sched.JOB_SCRIPT.name, "wt_spu_headcount_finalize_job.py")
        self.assertTrue(sched.JOB_SCRIPT.is_file())
        src = Path(__file__).with_name("wt_spu_headcount_scheduler.py").read_text(
            encoding="utf-8"
        )
        self.assertIn("--apply", src)
        self.assertNotIn("spu_headcount_finalize_closed_weeks", src)


class EntrypointShellSmokeTests(unittest.TestCase):
    def test_entrypoint_execs_command_with_scheduler_disabled(self):
        entry = ROOT / "server" / "wt_entrypoint.sh"
        sh = None
        for cand in ("bash", "sh"):
            try:
                subprocess.run(
                    [cand, "-c", "exit 0"],
                    check=True,
                    capture_output=True,
                    timeout=5,
                )
                sh = cand
                break
            except (FileNotFoundError, subprocess.SubprocessError):
                continue
        if sh is None:
            self.skipTest("no sh/bash for entrypoint smoke")

        env = os.environ.copy()
        env["WT_SPU_HEADCOUNT_SCHEDULER"] = "0"
        marker = ROOT / "server" / "_entrypoint_smoke_marker.txt"
        if marker.exists():
            marker.unlink()
        py = (
            "import pathlib; pathlib.Path(r'%s').write_text('ok', encoding='utf-8')"
            % str(marker).replace("\\", "/")
        )
        proc = subprocess.run(
            [sh, str(entry), sys.executable, "-c", py],
            capture_output=True,
            text=True,
            timeout=15,
            env=env,
            cwd=str(ROOT / "server"),
        )
        err = (proc.stderr or "") + (proc.stdout or "")
        if proc.returncode != 0 and (
            "cannot execute" in err.lower()
            or "bad interpreter" in err.lower()
            or "no such file" in err.lower()
        ):
            self.skipTest("entrypoint not runnable via local sh: %s" % err[:200])
        self.assertEqual(proc.returncode, 0, msg=err)
        self.assertTrue(marker.is_file())
        self.assertEqual(marker.read_text(encoding="utf-8"), "ok")
        marker.unlink(missing_ok=True)


if __name__ == "__main__":
    unittest.main()
