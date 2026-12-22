-- Единый снимок appData (тот же JSON, что в localStorage worktime_three_tables_v1).
-- Код приложения при обновлении этот файл не перезаписывает: данные живут в PostgreSQL.

CREATE TABLE IF NOT EXISTS app_state (
    id          SMALLINT PRIMARY KEY CHECK (id = 1),
    payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
    version     INTEGER NOT NULL DEFAULT 0,
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by  TEXT NOT NULL DEFAULT ''
);

INSERT INTO app_state (id, payload, version)
VALUES (1, '{}'::jsonb, 0)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS app_sessions (
    token_hash  TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS app_sessions_expires_at ON app_sessions (expires_at);

-- Полный остаток 1С и задания на пересчёт. Не входят в app_state.payload и SoftSync.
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
