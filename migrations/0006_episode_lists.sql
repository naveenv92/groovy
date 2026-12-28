CREATE TABLE episode_lists (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('favorites','later','queue')),
  episode_id TEXT NOT NULL,
  playback TEXT NOT NULL,
  position INTEGER NOT NULL,
  PRIMARY KEY(user_id,kind,episode_id)
);
CREATE INDEX episode_lists_order ON episode_lists(user_id,kind,position);
