-- Apply as the application's database owner. Keep this schema out of Data API.
CREATE SCHEMA IF NOT EXISTS nyush_private;
REVOKE ALL ON SCHEMA nyush_private FROM PUBLIC;

-- The ASCII checks accept only the normalized names and mailboxes used by the app.
CREATE TABLE IF NOT EXISTS nyush_private.claims (
    name text COLLATE "C" PRIMARY KEY
        CHECK (name ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$' AND name NOT LIKE 'xn--%'),
    owner text COLLATE "C" NOT NULL UNIQUE
        CHECK (length(owner) <= 72 AND owner ~ '^[a-z0-9_-]+([.][a-z0-9_-]+)*@nyu[.]edu$'),
    target text CHECK (length(target) <= 2048 AND target LIKE 'https://%'),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Migrate existing redirects in place. Keep both modes under the same owner and name constraints.
ALTER TABLE nyush_private.claims
    ADD COLUMN IF NOT EXISTS profile text,
    ALTER COLUMN target DROP NOT NULL,
    DROP CONSTRAINT IF EXISTS claims_content_check,
    ADD CONSTRAINT claims_content_check CHECK (
        (target IS NULL) <> (profile IS NULL)
        AND (profile IS NULL OR (length(profile) <= 100000 AND json_typeof(profile::json) = 'object'))
    );

CREATE TABLE IF NOT EXISTS nyush_private.rate_limits (
    bucket text PRIMARY KEY,
    expires_at timestamptz NOT NULL,
    hits integer NOT NULL
);
CREATE INDEX IF NOT EXISTS rate_limits_expiry ON nyush_private.rate_limits (expires_at);

-- No row policies grant access to non-owner roles, including API clients.
REVOKE ALL ON nyush_private.claims, nyush_private.rate_limits FROM PUBLIC;
ALTER TABLE nyush_private.claims ENABLE ROW LEVEL SECURITY;
ALTER TABLE nyush_private.rate_limits ENABLE ROW LEVEL SECURITY;
