-- Decision 0002: which device to tell when a space changes. Holds no contact
-- data and no credentials, only that a space changed and when.
--
-- Since decision 0003 (revised), `allowlist` is no longer a mirror of PDS member
-- lists: it is what com.atproto.managedspace.checkAccess answers from.
CREATE TABLE space_watches (
  token_hash     TEXT PRIMARY KEY,   -- hex SHA-256 of the notify token
  space_ref      TEXT NOT NULL,
  recipient_did  TEXT NOT NULL,
  device_id      TEXT NOT NULL,      -- random per install
  created_at     INTEGER NOT NULL,   -- ms epoch
  changed_at     INTEGER,            -- ms epoch; NULL once the device has pulled
  UNIQUE (recipient_did, device_id, space_ref)
);
