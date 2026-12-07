-- schema.sql: the table that stores Zoomy email sign-ups (run once per database).
-- D1 is SQLite, so this is plain SQLite.

CREATE TABLE IF NOT EXISTS signups (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,  -- row number, counts up by itself
  email      TEXT NOT NULL UNIQUE,               -- UNIQUE = the same email can't be saved twice
  source     TEXT NOT NULL DEFAULT 'website',    -- which form it came from
  country    TEXT,                               -- two-letter country code from Cloudflare, e.g. AU
  created_at TEXT NOT NULL                       -- when they signed up (UTC, ISO format)
);

-- Makes "newest sign-ups first" fast once the list gets big.
CREATE INDEX IF NOT EXISTS signups_created_at ON signups (created_at);
