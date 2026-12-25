-- Stops a revoked recipient redeeming an auto link made before the revocation.
-- Rows are swept once every invite they could block has expired.
CREATE TABLE revocations (
  issuer_did   TEXT NOT NULL,
  space_ref    TEXT NOT NULL,
  revoked_did  TEXT NOT NULL,
  revoked_at   INTEGER NOT NULL,   -- ms epoch
  PRIMARY KEY (issuer_did, space_ref, revoked_did)
);
CREATE INDEX revocations_revoked_at ON revocations (revoked_at);

-- 0 for invites that predate this column: any revocation blocks them.
ALTER TABLE invites ADD COLUMN created_at INTEGER NOT NULL DEFAULT 0;
