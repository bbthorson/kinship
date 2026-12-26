-- Supports listing which spaces a given recipient can read (GET /api/v1/allowlist?did=...)
-- in (space_ref, allowed_did) order without a table scan or sort.
-- Listing all spaces or one space already uses the primary key (issuer_did, space_ref, allowed_did).
CREATE INDEX allowlist_by_allowed ON allowlist (issuer_did, allowed_did, space_ref);
