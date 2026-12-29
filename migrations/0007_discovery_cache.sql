CREATE TABLE discovery_cache (
 category TEXT PRIMARY KEY,
 items TEXT,
 expires INTEGER NOT NULL DEFAULT 0,
 lease_token TEXT,
 lease_owner TEXT,
 lease_expires INTEGER NOT NULL DEFAULT 0
);
