-- Apply once to a dedicated database as the schema owner, before enabling OAuth.
BEGIN;
CREATE TABLE game_accounts (
  id uuid PRIMARY KEY,
  provider text NOT NULL CHECK (provider IN ('yandex','vk')),
  subject text NOT NULL,
  name text,
  name_key text,
  suffix text CHECK (suffix ~ '^[0-9]{4,5}$'),
  rename_after timestamptz,
  revision integer NOT NULL DEFAULT 0 CHECK (revision >= 0),
  save jsonb,
  UNIQUE (provider,subject),
  UNIQUE (name_key,suffix),
  CHECK ((revision=0 AND name IS NULL AND name_key IS NULL AND suffix IS NULL AND save IS NULL)
    OR (revision>0 AND name IS NOT NULL AND name_key IS NOT NULL AND suffix IS NOT NULL AND save IS NOT NULL))
);
CREATE TABLE game_sessions (
  digest text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES game_accounts ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX game_session_expiry ON game_sessions(expires_at);
COMMIT;
