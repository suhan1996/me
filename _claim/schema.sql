CREATE TABLE IF NOT EXISTS claims (
    name TEXT PRIMARY KEY COLLATE NOCASE NOT NULL,
    owner TEXT UNIQUE COLLATE NOCASE NOT NULL,
    target TEXT CHECK (length(target) <= 2048 AND target LIKE 'https://%'),
    profile TEXT CHECK (profile IS NULL OR
        (length(profile) <= 100000 AND json_valid(profile) AND json_type(profile) = 'object')),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((target IS NULL) <> (profile IS NULL))
);
