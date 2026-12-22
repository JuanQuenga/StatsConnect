-- Trimmed game API responses. Rows are safe to delete at any time.
CREATE TABLE cache (
  key TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  fetched_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX cache_expires ON cache (expires_at);

-- Players seen in lookups and leaderboards, for name search.
CREATE TABLE players (
  game TEXT NOT NULL,
  tag TEXT NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  trophies INTEGER NOT NULL,
  club TEXT,
  seen_at INTEGER NOT NULL,
  PRIMARY KEY (game, tag)
) WITHOUT ROWID;
CREATE INDEX players_name ON players (game, name_key);

-- One trophy reading per player per day.
CREATE TABLE trophies (
  game TEXT NOT NULL,
  tag TEXT NOT NULL,
  day INTEGER NOT NULL,
  trophies INTEGER NOT NULL,
  PRIMARY KEY (game, tag, day)
) WITHOUT ROWID;

-- Battles already counted, so one that shows up in two logs counts once.
CREATE TABLE battles (
  id TEXT PRIMARY KEY,
  day INTEGER NOT NULL
) WITHOUT ROWID;

-- Daily use and win counts. kind: battles | brawler | map | card | deck.
CREATE TABLE usage (
  game TEXT NOT NULL,
  kind TEXT NOT NULL,
  day INTEGER NOT NULL,
  key TEXT NOT NULL,
  uses INTEGER NOT NULL,
  wins INTEGER NOT NULL,
  PRIMARY KEY (game, kind, day, key)
) WITHOUT ROWID;
