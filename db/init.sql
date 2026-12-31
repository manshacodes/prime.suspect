-- The show's own data -------------------------------------------------------
-- Demo calls. Nobody's phone rings: a call is connected once it is saved here.
CREATE TABLE calls (
    id         uuid PRIMARY KEY,
    kind       text NOT NULL CHECK (kind IN ('guest', 'probe')),
    name       text NOT NULL,  -- who is calling
    "to"       text NOT NULL,  -- who they are calling
    from_city  text NOT NULL,
    to_city    text NOT NULL,
    sent_at    timestamptz NOT NULL,
    saved_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX calls_recent ON calls (kind, saved_at DESC);

-- Every release carries the full configuration. The newest row is live.
CREATE TABLE releases (
    id         serial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    title      text NOT NULL,
    config     jsonb NOT NULL
);

CREATE TABLE service_status (
    service   text PRIMARY KEY,
    beat_at   timestamptz NOT NULL,
    detail    jsonb NOT NULL
);

CREATE TABLE app_logs (
    id         bigserial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    service    text NOT NULL,
    level      text NOT NULL,
    message    text NOT NULL
);

CREATE TABLE stage (
    only_row    boolean PRIMARY KEY DEFAULT true CHECK (only_row),
    midnight_at timestamptz NOT NULL
);

INSERT INTO stage (midnight_at) VALUES (now() + interval '10 minutes');
INSERT INTO releases (title, config) VALUES (
    'Opening night',
    '{"worker_queue": "calls", "fx_frames": 50, "fx_ttl_seconds": 60, "wall_screens": 2, "banner": "Midnight is close. Call home."}'
);

-- The detective's own notebook ---------------------------------------------
CREATE SCHEMA casefile;
CREATE TABLE casefile.cases (
    id        serial PRIMARY KEY,
    opened_at timestamptz NOT NULL DEFAULT now(),
    state     text NOT NULL,
    data      jsonb NOT NULL
);
CREATE TABLE casefile.saved_checks (
    id         serial PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now(),
    symptom    text NOT NULL,
    cause      text NOT NULL,
    fix        text NOT NULL,
    signature  jsonb NOT NULL,
    from_case  int NOT NULL,
    solved_by  text NOT NULL,
    uses       int NOT NULL DEFAULT 0,
    retired    boolean NOT NULL DEFAULT false
);

-- Who may do what -----------------------------------------------------------
-- These passwords only work inside the private Docker network. No database
-- port is published to the host.
CREATE ROLE show_app  LOGIN PASSWORD 'show' CONNECTION LIMIT 20;
CREATE ROLE detective LOGIN PASSWORD 'detective';   -- can look, cannot touch
CREATE ROLE operator  LOGIN PASSWORD 'operator';    -- used only after a person approves
CREATE ROLE judge     LOGIN PASSWORD 'judge' SUPERUSER;

GRANT SELECT, INSERT, UPDATE, DELETE ON calls, service_status, app_logs TO show_app;
GRANT SELECT ON releases, stage TO show_app;
GRANT USAGE ON SEQUENCE app_logs_id_seq TO show_app;

-- Only counts connections. It shows nothing about what they are doing.
CREATE VIEW show_connections AS
    SELECT (SELECT count(*) FROM pg_stat_activity WHERE usename = 'show_app') AS used,
           (SELECT rolconnlimit FROM pg_roles WHERE rolname = 'show_app') AS allowed;

GRANT SELECT ON calls, releases, service_status, app_logs, show_connections TO detective;
GRANT USAGE ON SCHEMA casefile TO detective;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA casefile TO detective;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA casefile TO detective;

GRANT SELECT, INSERT ON releases TO operator;
GRANT USAGE ON SEQUENCE releases_id_seq TO operator;
