# -*- coding: utf-8 -*-
"""
In-container планировщик автофиксации численности СПУ (Timeweb App Platform).

Запускается рядом с gunicorn из wt_entrypoint.sh.
Вызывает уже готовый wt_spu_headcount_finalize_job.py --apply.
Не меняет алгоритм FTE / spuHeadcountFacts.

Слоты Europe/Moscow:
  Чт 11:00 — основная; Чт 15:00 / Пт 11:00 — резерв.
После рестарта контейнера: если уже наступил Чт 11:00 для eligible недели —
однократный catch-up (job идемпотентен: final/corrected не перезаписывает).

Ошибка job/планировщика не должна ронять gunicorn (отдельный процесс + try/except).
Параллельный запуск job исключается file-lock.
"""
from __future__ import annotations

import argparse
import os
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Callable
from zoneinfo import ZoneInfo

JOB_SCRIPT = Path(__file__).resolve().with_name("wt_spu_headcount_finalize_job.py")
DEFAULT_LOCK = Path(os.environ.get("WT_SPU_HEADCOUNT_LOCK", "/tmp/wt_spu_headcount_finalize.lock"))
DEFAULT_STATE = Path(
    os.environ.get("WT_SPU_HEADCOUNT_SCHED_STATE", "/tmp/wt_spu_headcount_scheduler.state")
)
POLL_SEC = float(os.environ.get("WT_SPU_HEADCOUNT_SCHED_POLL", "30"))

# (weekday Mon=0, hour, minute) — Europe/Moscow
SCHEDULE_SLOTS: tuple[tuple[int, int, int], ...] = (
    (3, 11, 0),  # Thursday 11:00
    (3, 15, 0),  # Thursday 15:00
    (4, 11, 0),  # Friday 11:00
)


def moscow_tz():
    try:
        return ZoneInfo("Europe/Moscow")
    except Exception:
        return timezone(timedelta(hours=3), name="Europe/Moscow")


def moscow_now(now: datetime | None = None) -> datetime:
    tz = moscow_tz()
    if now is None:
        return datetime.now(tz)
    if now.tzinfo is None:
        return now.replace(tzinfo=tz)
    return now.astimezone(tz)


def slot_key(dt: datetime) -> str:
    m = moscow_now(dt)
    return m.strftime("%Y-%m-%dT%H:%M")


def iter_slot_occurrences(
    *,
    now: datetime,
    lookback_days: int = 8,
) -> list[datetime]:
    """Слоты в (now - lookback, now], по возрастанию."""
    now_m = moscow_now(now)
    start = now_m - timedelta(days=lookback_days)
    out: list[datetime] = []
    day = start.date()
    end_day = now_m.date()
    tz = moscow_tz()
    while day <= end_day:
        wd = day.weekday()
        for swd, hour, minute in SCHEDULE_SLOTS:
            if wd != swd:
                continue
            occ = datetime(day.year, day.month, day.day, hour, minute, tzinfo=tz)
            if start < occ <= now_m:
                out.append(occ)
        day += timedelta(days=1)
    out.sort()
    return out


def due_slot_keys(
    *,
    now: datetime,
    completed: set[str],
    lookback_days: int = 8,
) -> list[str]:
    keys: list[str] = []
    for occ in iter_slot_occurrences(now=now, lookback_days=lookback_days):
        k = slot_key(occ)
        if k not in completed:
            keys.append(k)
    return keys


def load_completed(path: Path) -> set[str]:
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return set()
    except OSError:
        return set()
    return {ln.strip() for ln in text.splitlines() if ln.strip()}


def save_completed(path: Path, completed: set[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    ordered = sorted(completed)
    # Храним не больше ~60 ключей (запас на рестарты)
    if len(ordered) > 60:
        ordered = ordered[-60:]
    path.write_text("\n".join(ordered) + ("\n" if ordered else ""), encoding="utf-8")


class JobFileLock:
    """Эксклюзивный lock на файл (fcntl на Linux; msvcrt на Windows)."""

    def __init__(self, path: Path):
        self.path = path
        self._fh = None

    def acquire(self, *, blocking: bool = False) -> bool:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._fh = open(self.path, "a+", encoding="utf-8")
        try:
            if sys.platform == "win32":
                import msvcrt

                self._fh.seek(0)
                if self._fh.read(1) == "":
                    self._fh.write("0")
                    self._fh.flush()
                self._fh.seek(0)
                flags = msvcrt.LK_LOCK if blocking else msvcrt.LK_NBLCK
                try:
                    msvcrt.locking(self._fh.fileno(), flags, 1)
                except OSError:
                    self.release()
                    return False
                return True
            import fcntl

            op = fcntl.LOCK_EX
            if not blocking:
                op |= fcntl.LOCK_NB
            try:
                fcntl.flock(self._fh.fileno(), op)
            except BlockingIOError:
                self.release()
                return False
            return True
        except Exception:
            self.release()
            return False

    def release(self) -> None:
        fh = self._fh
        self._fh = None
        if fh is None:
            return
        try:
            if sys.platform == "win32":
                import msvcrt

                fh.seek(0)
                try:
                    msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
                except OSError:
                    pass
            else:
                import fcntl

                fcntl.flock(fh.fileno(), fcntl.LOCK_UN)
        except Exception:
            pass
        try:
            fh.close()
        except Exception:
            pass

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.release()


def run_finalize_job(
    *,
    python_exe: str | None = None,
    job_script: Path | None = None,
    apply: bool = True,
    extra_args: list[str] | None = None,
    timeout_sec: float = 300.0,
) -> int:
    exe = python_exe or sys.executable
    script = job_script or JOB_SCRIPT
    cmd = [exe, str(script)]
    if apply:
        cmd.append("--apply")
    if extra_args:
        cmd.extend(extra_args)
    proc = subprocess.run(
        cmd,
        cwd=str(script.parent),
        capture_output=True,
        text=True,
        timeout=timeout_sec,
        check=False,
    )
    if proc.stdout:
        sys.stdout.write(proc.stdout)
        sys.stdout.flush()
    if proc.stderr:
        sys.stderr.write(proc.stderr)
        sys.stderr.flush()
    return int(proc.returncode)


def run_job_with_lock(
    lock_path: Path,
    runner: Callable[[], int] | None = None,
) -> tuple[bool, int | None]:
    """
    Returns (acquired, exit_code).
    acquired=False → параллельный запуск пропущен.
    """
    lock = JobFileLock(lock_path)
    if not lock.acquire(blocking=False):
        _log("spu_headcount_scheduler: skip parallel (lock busy)", err=True)
        return False, None
    try:
        fn = runner or (lambda: run_finalize_job())
        code = int(fn())
        return True, code
    finally:
        lock.release()


def _log(msg: str, *, err: bool = False) -> None:
    stream = sys.stderr if err else sys.stdout
    print(msg, file=stream, flush=True)


def process_due(
    *,
    now: datetime | None = None,
    completed: set[str] | None = None,
    state_path: Path | None = None,
    lock_path: Path | None = None,
    runner: Callable[[], int] | None = None,
    lookback_days: int = 8,
) -> list[str]:
    """
    Запускает job для каждого ещё не отмеченного слота <= now.
    Возвращает список обработанных (или пропущенных из‑за lock) ключей, добавленных в completed.
    При busy lock ключ НЕ помечается — повтор на следующем тике / catch-up.
    """
    now_m = moscow_now(now)
    path = state_path or DEFAULT_STATE
    done = completed if completed is not None else load_completed(path)
    lock = lock_path or DEFAULT_LOCK
    fired: list[str] = []
    for key in due_slot_keys(now=now_m, completed=done, lookback_days=lookback_days):
        _log("spu_headcount_scheduler: due slot %s" % key)
        try:
            acquired, code = run_job_with_lock(lock, runner=runner)
        except Exception as exc:  # noqa: BLE001
            _log(
                "spu_headcount_scheduler: slot %s runner error %s (will retry)"
                % (key, exc),
                err=True,
            )
            break
        if not acquired:
            break
        if code not in (0, None):
            _log(
                "spu_headcount_scheduler: slot %s exit=%s (not marked, retry later)"
                % (key, code),
                err=True,
            )
            break
        done.add(key)
        fired.append(key)
        save_completed(path, done)
        _log("spu_headcount_scheduler: slot %s finished exit=%s" % (key, code))
    return fired


def scheduler_loop(
    *,
    poll_sec: float = POLL_SEC,
    state_path: Path | None = None,
    lock_path: Path | None = None,
    runner: Callable[[], int] | None = None,
    now_fn: Callable[[], datetime] | None = None,
    max_iterations: int | None = None,
) -> None:
    """
    Бесконечный цикл (или max_iterations для тестов).
    Любое исключение логируется; цикл продолжается — gunicorn не затрагивается.
    """
    path = state_path or DEFAULT_STATE
    lock = lock_path or DEFAULT_LOCK
    clock = now_fn or (lambda: moscow_now())
    _log(
        "spu_headcount_scheduler: start poll=%ss slots=Thu11,Thu15,Fri11 Europe/Moscow"
        % poll_sec
    )
    # Catch-up сразу после старта (рестарт контейнера / Persistent)
    try:
        process_due(
            now=clock(),
            state_path=path,
            lock_path=lock,
            runner=runner,
        )
    except Exception as exc:  # noqa: BLE001
        _log("spu_headcount_scheduler: catch-up error %s" % exc, err=True)

    n = 0
    while max_iterations is None or n < max_iterations:
        n += 1
        try:
            time.sleep(poll_sec)
            process_due(
                now=clock(),
                state_path=path,
                lock_path=lock,
                runner=runner,
            )
        except Exception as exc:  # noqa: BLE001
            _log("spu_headcount_scheduler: loop error %s" % exc, err=True)
            try:
                time.sleep(min(poll_sec, 5.0))
            except Exception:
                pass


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="SPU headcount in-container scheduler")
    p.add_argument(
        "--once",
        action="store_true",
        help="Один проход due/catch-up и выход (для диагностики)",
    )
    p.add_argument("--poll", type=float, default=POLL_SEC)
    p.add_argument("--state", default=str(DEFAULT_STATE))
    p.add_argument("--lock", default=str(DEFAULT_LOCK))
    p.add_argument(
        "--dry-run-job",
        action="store_true",
        help="Вызывать job без --apply (только для локальной проверки)",
    )
    args = p.parse_args(argv)

    state_path = Path(args.state)
    lock_path = Path(args.lock)

    def _runner() -> int:
        return run_finalize_job(apply=not args.dry_run_job)

    if args.once:
        try:
            process_due(
                state_path=state_path,
                lock_path=lock_path,
                runner=_runner,
            )
        except Exception as exc:  # noqa: BLE001
            _log("spu_headcount_scheduler: once error %s" % exc, err=True)
            return 0  # не роняем entrypoint-сценарии
        return 0

    scheduler_loop(
        poll_sec=args.poll,
        state_path=state_path,
        lock_path=lock_path,
        runner=_runner,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
