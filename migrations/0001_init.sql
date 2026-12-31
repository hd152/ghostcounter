CREATE TABLE sites (
	id INTEGER PRIMARY KEY,
	code TEXT NOT NULL UNIQUE,
	name TEXT NOT NULL,
	domain TEXT NOT NULL,
	created_day INTEGER NOT NULL,
	-- Last day already summarised into `stats`. Later days are read from `hits`.
	rolled_through INTEGER NOT NULL,
	-- Set when deleted; the hourly job then removes the data in small chunks.
	deleted INTEGER NOT NULL DEFAULT 0
);

-- Raw pageviews, kept for a few days. WITHOUT ROWID and no secondary indexes:
-- each pageview must cost exactly one billed row write.
CREATE TABLE hits (
	site_id INTEGER NOT NULL,
	day INTEGER NOT NULL,      -- days since 1970-01-01 in the configured time zone
	id INTEGER NOT NULL,       -- random
	hour INTEGER NOT NULL,
	visitor INTEGER NOT NULL,  -- hash that can't be linked across days or sites
	event INTEGER NOT NULL,    -- 1 = custom event, `path` holds its name
	path TEXT NOT NULL,
	ref TEXT NOT NULL,
	campaign TEXT NOT NULL,
	browser TEXT NOT NULL,
	os TEXT NOT NULL,
	device TEXT NOT NULL,
	country TEXT NOT NULL,
	PRIMARY KEY (site_id, day, id)
) WITHOUT ROWID;

-- Daily summaries, kept forever.
CREATE TABLE stats (
	site_id INTEGER NOT NULL,
	dim TEXT NOT NULL,
	day INTEGER NOT NULL,
	key TEXT NOT NULL,
	views INTEGER NOT NULL,
	visitors INTEGER NOT NULL,
	PRIMARY KEY (site_id, dim, day, key)
) WITHOUT ROWID;

-- Short-lived copy of each site's summary of days not yet in `stats`, so that
-- reloading the dashboard doesn't read every raw hit again.
CREATE TABLE live (
	site_id INTEGER PRIMARY KEY,
	rolled_through INTEGER NOT NULL,
	created INTEGER NOT NULL,  -- milliseconds since 1970
	expires INTEGER NOT NULL,
	data TEXT NOT NULL
);

-- One random salt a day for visitor hashes. Deleted once the day is over.
CREATE TABLE salts (
	day INTEGER PRIMARY KEY,
	salt TEXT NOT NULL
);
