-- Composable managed-space policies (pair & ring) and zero-PII ring projection.
-- Holds only DIDs, opaque space refs, and ring names — never contact names, notes, or PII.

CREATE TABLE space_policies (
  owner_did   TEXT NOT NULL,
  space_ref   TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('pair', 'ring')),
  peer_did    TEXT,
  max_ring    TEXT CHECK (max_ring IS NULL OR max_ring IN ('support', 'sympathy', 'affinity', 'clan')),
  allow_write INTEGER NOT NULL DEFAULT 0,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (owner_did, space_ref)
);
CREATE INDEX space_policies_owner_kind ON space_policies (owner_did, kind);

CREATE TABLE ring_members (
  owner_did   TEXT NOT NULL,
  member_did  TEXT NOT NULL,
  ring        TEXT NOT NULL CHECK (ring IN ('support', 'sympathy', 'affinity', 'clan')),
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (owner_did, member_did)
);
