# -*- coding: utf-8 -*-
"""Полный остаток 1С и задания на пересчёт. Не входят в общий state и SoftSync."""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from typing import Any

OS_AUX_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
OS_AUX_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,80}$")
OS_JOB_ACTIVE = frozenset({"issued", "partial"})
OS_LEDGER_MAX_ITEMS = 20000
OS_JOB_MAX_ITEMS = 500

ENSURE_SQL = """
CREATE TABLE IF NOT EXISTS order_strikes_ledger (
    id          SMALLINT PRIMARY KEY CHECK (id = 1),
    as_of_date  TEXT NOT NULL DEFAULT '',
    load_id     TEXT NOT NULL DEFAULT '',
    by_key      JSONB NOT NULL DEFAULT '{}'::jsonb,
    loaded_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    loaded_by   TEXT NOT NULL DEFAULT '',
    version     INTEGER NOT NULL DEFAULT 0
);
INSERT INTO order_strikes_ledger (id, as_of_date, load_id, by_key, loaded_by, version)
VALUES (1, '', '', '{}'::jsonb, '', 0)
ON CONFLICT (id) DO NOTHING;
CREATE TABLE IF NOT EXISTS order_strikes_recount_jobs (
    job_id                  TEXT PRIMARY KEY,
    issued_date             TEXT NOT NULL,
    issued_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    issued_by_user_id       TEXT NOT NULL DEFAULT '',
    assignee_employee_id    TEXT NOT NULL DEFAULT '',
    status                  TEXT NOT NULL,
    required_items          JSONB NOT NULL DEFAULT '[]'::jsonb,
    extra_items             JSONB NOT NULL DEFAULT '[]'::jsonb,
    version                 INTEGER NOT NULL DEFAULT 1,
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
"""


def _json_load(raw: Any) -> Any:
    if isinstance(raw, (dict, list)):
        return raw
    if isinstance(raw, (bytes, bytearray)):
        raw = raw.decode("utf-8")
    if isinstance(raw, str) and raw:
        return json.loads(raw)
    return raw


def _name_key(name: Any) -> str:
    return " ".join(str(name or "").split()).strip()


def ensure_tables(cur) -> None:
    cur.execute(ENSURE_SQL)


def bump_app_state_version(cur, updated_by: str) -> int:
    cur.execute(
        """
        UPDATE app_state
        SET version = version + 1,
            updated_at = NOW(),
            updated_by = %s
        WHERE id = 1
        RETURNING version
        """,
        (updated_by,),
    )
    row = cur.fetchone()
    return int(row[0]) if row else 0


def load_ledger(cur) -> dict:
    ensure_tables(cur)
    cur.execute(
        """
        SELECT as_of_date, load_id, by_key, loaded_at, loaded_by, version
        FROM order_strikes_ledger
        WHERE id = 1
        """
    )
    row = cur.fetchone()
    if not row:
        return {
            "as_of_date": "",
            "load_id": "",
            "by_key": {},
            "loaded_at": "",
            "loaded_by": "",
            "version": 0,
        }
    loaded_at = row[3]
    if hasattr(loaded_at, "isoformat"):
        loaded_at = loaded_at.isoformat()
    by_key = _json_load(row[2]) or {}
    if not isinstance(by_key, dict):
        by_key = {}
    return {
        "as_of_date": str(row[0] or ""),
        "load_id": str(row[1] or ""),
        "by_key": by_key,
        "loaded_at": str(loaded_at or ""),
        "loaded_by": str(row[4] or ""),
        "version": int(row[5] or 0),
    }


def save_ledger(cur, as_of: str, load_id: str, by_key: dict, loaded_by: str) -> dict:
    ensure_tables(cur)
    current = load_ledger(cur)
    next_v = int(current.get("version") or 0) + 1
    cur.execute(
        """
        INSERT INTO order_strikes_ledger (id, as_of_date, load_id, by_key, loaded_at, loaded_by, version)
        VALUES (1, %s, %s, %s::jsonb, NOW(), %s, %s)
        ON CONFLICT (id) DO UPDATE
        SET as_of_date = EXCLUDED.as_of_date,
            load_id = EXCLUDED.load_id,
            by_key = EXCLUDED.by_key,
            loaded_at = NOW(),
            loaded_by = EXCLUDED.loaded_by,
            version = EXCLUDED.version
        """,
        (as_of, load_id, json.dumps(by_key, ensure_ascii=False), loaded_by, next_v),
    )
    return load_ledger(cur)


def _job_from_row(row) -> dict:
    issued_at = row[2]
    updated_at = row[9]
    if hasattr(issued_at, "isoformat"):
        issued_at = issued_at.isoformat()
    if hasattr(updated_at, "isoformat"):
        updated_at = updated_at.isoformat()
    required = _json_load(row[6]) or []
    extra = _json_load(row[7]) or []
    if not isinstance(required, list):
        required = []
    if not isinstance(extra, list):
        extra = []
    return {
        "job_id": str(row[0] or ""),
        "issued_date": str(row[1] or ""),
        "issued_at": str(issued_at or ""),
        "issued_by_user_id": str(row[3] or ""),
        "assignee_employee_id": str(row[4] or ""),
        "status": str(row[5] or ""),
        "required_items": required,
        "extra_items": extra,
        "version": int(row[8] or 0),
        "updated_at": str(updated_at or ""),
    }


def list_jobs(cur) -> list[dict]:
    ensure_tables(cur)
    cur.execute(
        """
        SELECT job_id, issued_date, issued_at, issued_by_user_id, assignee_employee_id,
               status, required_items, extra_items, version, updated_at
        FROM order_strikes_recount_jobs
        ORDER BY issued_at DESC, job_id DESC
        """
    )
    rows = cur.fetchall() or []
    return [_job_from_row(row) for row in rows]


def get_job(cur, job_id: str) -> dict | None:
    ensure_tables(cur)
    cur.execute(
        """
        SELECT job_id, issued_date, issued_at, issued_by_user_id, assignee_employee_id,
               status, required_items, extra_items, version, updated_at
        FROM order_strikes_recount_jobs
        WHERE job_id = %s
        """,
        (job_id,),
    )
    row = cur.fetchone()
    return _job_from_row(row) if row else None


def insert_job(cur, job: dict) -> dict:
    ensure_tables(cur)
    cur.execute(
        """
        INSERT INTO order_strikes_recount_jobs (
            job_id, issued_date, issued_at, issued_by_user_id, assignee_employee_id,
            status, required_items, extra_items, version, updated_at
        ) VALUES (%s, %s, NOW(), %s, %s, %s, %s::jsonb, %s::jsonb, 1, NOW())
        """,
        (
            job["job_id"],
            job["issued_date"],
            job.get("issued_by_user_id") or "",
            job.get("assignee_employee_id") or "",
            job.get("status") or "issued",
            json.dumps(job.get("required_items") or [], ensure_ascii=False),
            json.dumps(job.get("extra_items") or [], ensure_ascii=False),
        ),
    )
    saved = get_job(cur, job["job_id"])
    return saved or job


def update_job(cur, job: dict, expected_v: int) -> dict | None:
    ensure_tables(cur)
    cur.execute(
        """
        UPDATE order_strikes_recount_jobs
        SET status = %s,
            required_items = %s::jsonb,
            extra_items = %s::jsonb,
            version = version + 1,
            updated_at = NOW()
        WHERE job_id = %s AND version = %s
        """,
        (
            job.get("status") or "",
            json.dumps(job.get("required_items") or [], ensure_ascii=False),
            json.dumps(job.get("extra_items") or [], ensure_ascii=False),
            job.get("job_id") or "",
            expected_v,
        ),
    )
    saved = get_job(cur, str(job.get("job_id") or ""))
    if not saved or int(saved.get("version") or 0) != int(expected_v) + 1:
        return None
    return saved


def replace_all_jobs(cur, jobs: list[dict]) -> None:
    ensure_tables(cur)
    cur.execute("DELETE FROM order_strikes_recount_jobs")
    for job in jobs:
        if not isinstance(job, dict):
            continue
        insert_job(cur, job)


def active_strike_ids(jobs: list[dict]) -> set[str]:
    out: set[str] = set()
    for job in jobs:
        if str(job.get("status") or "") not in OS_JOB_ACTIVE:
            continue
        for item in job.get("required_items") or []:
            if not isinstance(item, dict) or item.get("done") is True:
                continue
            for sid in item.get("strike_ids") or []:
                text = str(sid or "").strip()
                if text:
                    out.add(text)
    return out


def sanitize_by_key(raw: Any) -> tuple[dict | None, str | None]:
    if not isinstance(raw, dict) or not raw:
        return None, "Полный остаток пуст."
    if len(raw) > OS_LEDGER_MAX_ITEMS:
        return None, "Слишком много строк полного остатка."
    out: dict[str, float] = {}
    for name, qty in raw.items():
        key = _name_key(name)
        if not key:
            continue
        try:
            num = float(qty)
        except (TypeError, ValueError):
            return None, "Остаток должен быть числом."
        if num != num or num in (float("inf"), float("-inf")):
            return None, "Остаток должен быть конечным числом."
        if key in out:
            return None, "В полном остатке повторяется наименование товара."
        out[key] = num
    if not out:
        return None, "Полный остаток пуст."
    return out, None


def journal_items(payload: dict) -> list[dict]:
    root = payload.get("orderStrikes") if isinstance(payload, dict) else None
    items = root.get("items") if isinstance(root, dict) else None
    return [row for row in items or [] if isinstance(row, dict)]


def strike_unissued(row: dict, busy_ids: set[str]) -> bool:
    if not row:
        return False
    sid = str(row.get("strike_id") or "")
    if not sid or sid in busy_ids:
        return False
    if row.get("recounted") is True:
        return False
    if row.get("stock_loaded") is not True:
        return False
    try:
        qty = float(row.get("stock_qty"))
    except (TypeError, ValueError):
        return False
    return qty > 0


def source_matches(row: dict, source: str) -> bool:
    picker = str(row.get("picker_employee_id") or "")
    if source == "all":
        return True
    if source == "unset":
        return picker == ""
    return picker == source


def build_required_items(payload: dict, source: str, busy_ids: set[str], ledger: dict) -> list[dict]:
    grouped: dict[str, dict] = {}
    by_key = ledger.get("by_key") if isinstance(ledger.get("by_key"), dict) else {}
    for row in journal_items(payload):
        if not strike_unissued(row, busy_ids):
            continue
        if not source_matches(row, source):
            continue
        name = str(row.get("product_name") or "").strip()
        key = _name_key(name)
        if not key:
            continue
        item = grouped.get(key)
        if item is None:
            qty = row.get("stock_qty")
            if key in by_key:
                qty = by_key[key]
            elif name in by_key:
                qty = by_key[name]
            item = {
                "key": key,
                "name": name,
                "qty": qty,
                "strike_ids": [],
                "done": False,
            }
            grouped[key] = item
        sid = str(row.get("strike_id") or "")
        if sid and sid not in item["strike_ids"]:
            item["strike_ids"].append(sid)
    rows = list(grouped.values())
    rows.sort(key=lambda item: str(item.get("name") or "").lower())
    return rows


def sanitize_extra_items(raw: Any, required_keys: set[str]) -> tuple[list[dict] | None, str | None]:
    if raw is None:
        raw = []
    if not isinstance(raw, list):
        return None, "Дополнительные товары должны быть списком."
    if len(raw) > OS_JOB_MAX_ITEMS:
        return None, "Слишком много дополнительных товаров."
    out: list[dict] = []
    seen = set(required_keys)
    for row in raw:
        if not isinstance(row, dict):
            return None, "Дополнительный товар должен быть объектом."
        name = str(row.get("name") or "").strip()
        key = _name_key(row.get("key") or name)
        if not name or not key:
            return None, "У дополнительного товара должно быть наименование."
        if key in seen:
            continue
        seen.add(key)
        qty = row.get("qty")
        try:
            qty_num = float(qty) if qty is not None and qty != "" else None
        except (TypeError, ValueError):
            return None, "Остаток дополнительного товара должен быть числом."
        out.append({"key": key, "name": name, "qty": qty_num, "done": False})
    return out, None


def open_item_count(job: dict) -> int:
    n = 0
    for item in (job.get("required_items") or []) + (job.get("extra_items") or []):
        if isinstance(item, dict) and item.get("done") is not True:
            n += 1
    return n


def copy_names(job: dict) -> list[str]:
    names: list[str] = []
    seen: set[str] = set()
    for item in (job.get("required_items") or []) + (job.get("extra_items") or []):
        if not isinstance(item, dict) or item.get("done") is True:
            continue
        name = str(item.get("name") or "").strip()
        key = _name_key(name)
        if not name or key in seen:
            continue
        seen.add(key)
        names.append(name)
    return names


def apply_complete(job: dict, complete_keys: list[str] | None) -> tuple[dict, list[str]]:
    wanted = None
    if complete_keys is not None:
        wanted = {_name_key(key) for key in complete_keys if _name_key(key)}
    strike_ids: list[str] = []
    for bucket in ("required_items", "extra_items"):
        items = []
        for item in job.get(bucket) or []:
            if not isinstance(item, dict):
                continue
            row = dict(item)
            key = _name_key(row.get("key") or row.get("name"))
            if row.get("done") is True:
                items.append(row)
                continue
            if wanted is None or key in wanted:
                row["done"] = True
                if bucket == "required_items":
                    for sid in row.get("strike_ids") or []:
                        text = str(sid or "").strip()
                        if text:
                            strike_ids.append(text)
            items.append(row)
        job[bucket] = items
    if open_item_count(job) == 0:
        job["status"] = "done"
    else:
        job["status"] = "partial"
    return job, strike_ids


def mark_strikes_recounted(payload: dict, strike_ids: list[str], uid: str, today: str) -> dict:
    wanted = {str(sid) for sid in strike_ids if sid}
    if not wanted:
        return payload
    root = payload.get("orderStrikes") if isinstance(payload.get("orderStrikes"), dict) else {"items": []}
    items = list(root.get("items") or [])
    now = datetime.now(timezone.utc).isoformat()
    next_items = []
    for row in items:
        if not isinstance(row, dict):
            next_items.append(row)
            continue
        sid = str(row.get("strike_id") or "")
        if sid not in wanted:
            next_items.append(row)
            continue
        updated = dict(row)
        updated["recounted"] = True
        updated["recounted_at"] = today
        updated["updated_at"] = now
        updated["updated_by_user_id"] = uid
        next_items.append(updated)
    next_payload = dict(payload)
    next_root = dict(root)
    next_root["items"] = next_items
    next_payload["orderStrikes"] = next_root
    return next_payload


def backup_blob(cur) -> dict:
    ledger = load_ledger(cur)
    jobs = list_jobs(cur)
    return {
        "order_strikes_ledger": ledger if ledger.get("as_of_date") or ledger.get("by_key") else None,
        "order_strikes_recount_jobs": jobs,
    }


def restore_blob(cur, data: dict, loaded_by: str) -> tuple[bool, str | None]:
    ensure_tables(cur)
    if "order_strikes_ledger" in data:
        ledger = data.get("order_strikes_ledger")
        if ledger in (None, {}, ""):
            cur.execute(
                """
                UPDATE order_strikes_ledger
                SET as_of_date = '', load_id = '', by_key = '{}'::jsonb,
                    loaded_by = %s, version = version + 1, loaded_at = NOW()
                WHERE id = 1
                """,
                (loaded_by,),
            )
        elif isinstance(ledger, dict):
            by_key, err = sanitize_by_key(ledger.get("by_key") or {})
            if err:
                return False, err
            as_of = str(ledger.get("as_of_date") or "").strip()
            if as_of and not OS_AUX_DATE_RE.match(as_of):
                return False, "Дата полного остатка должна быть в формате ГГГГ-ММ-ДД."
            save_ledger(cur, as_of, str(ledger.get("load_id") or ""), by_key or {}, loaded_by)
        else:
            return False, "Полный остаток в копии повреждён."
    if "order_strikes_recount_jobs" in data:
        jobs_raw = data.get("order_strikes_recount_jobs")
        if jobs_raw is None:
            jobs_raw = []
        if not isinstance(jobs_raw, list):
            return False, "Задания на пересчёт в копии повреждены."
        clean_jobs = []
        for job in jobs_raw:
            if not isinstance(job, dict):
                return False, "Задание на пересчёт в копии повреждено."
            job_id = str(job.get("job_id") or "").strip()
            if not job_id or not OS_AUX_ID_RE.match(job_id):
                return False, "Некорректный идентификатор задания."
            status = str(job.get("status") or "")
            if status not in ("issued", "partial", "done", "cancelled"):
                return False, "Некорректное состояние задания."
            issued_date = str(job.get("issued_date") or "").strip()
            if not OS_AUX_DATE_RE.match(issued_date):
                return False, "Дата выдачи задания должна быть в формате ГГГГ-ММ-ДД."
            clean_jobs.append(
                {
                    "job_id": job_id,
                    "issued_date": issued_date,
                    "issued_by_user_id": str(job.get("issued_by_user_id") or ""),
                    "assignee_employee_id": str(job.get("assignee_employee_id") or ""),
                    "status": status,
                    "required_items": job.get("required_items") if isinstance(job.get("required_items"), list) else [],
                    "extra_items": job.get("extra_items") if isinstance(job.get("extra_items"), list) else [],
                }
            )
        replace_all_jobs(cur, clean_jobs)
    return True, None
