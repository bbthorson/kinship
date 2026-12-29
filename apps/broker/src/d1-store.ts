import {
  ACCESS_RINGS,
  type AccessRing,
  AccessRingSchema,
  type AllowlistEntry,
  AllowlistEntrySchema,
  type Invite,
  InviteSchema,
  MAX_INVITE_TTL_S,
  type PushDevice,
  PushDeviceSchema,
  RING_RANK,
  type RingMember,
  type SealedVcf,
  SealedVcfSchema,
  type SpaceChange,
  SpaceChangeSchema,
  type SpacePolicy,
  type StoredSpacePolicy,
  StoredSpacePolicySchema,
} from '@kinship/core';
import { z } from 'zod';
import type { AllowlistQuery, BrokerStore, PendingRequest, Watch } from './store';

const InviteRow = z.object({
  issuer_did: z.string(),
  bundle_id: z.string(),
  space_refs: z.string(),
  max_uses: z.number(),
  uses: z.number(),
  created_at: z.number(),
  expires_at: z.number(),
  approval_mode: z.string(),
  allow_vcf_fallback: z.number(),
});

const PendingRow = z.object({
  id: z.string(),
  issuer_did: z.string(),
  requester_did: z.string(),
  bundle_id: z.string(),
  space_refs: z.string(),
  created_at: z.number(),
  status: z.enum(['pending', 'approved', 'denied']),
});

const WatchRow = z.object({ token_hash: z.string(), space_ref: z.string(), recipient_did: z.string(), device_id: z.string() });
const ChangeRow = z.object({ space_ref: z.string(), changed_at: z.number() });
const AllowlistRow = z.object({ space_ref: z.string(), allowed_did: z.string(), granted_at: z.number() });
const PolicyRow = z.object({
  owner_did: z.string(),
  space_ref: z.string(),
  kind: z.enum(['pair', 'ring']),
  peer_did: z.string().nullable(),
  max_ring: AccessRingSchema.nullable(),
  allow_write: z.number(),
  updated_at: z.number(),
});
const RingMemberRow = z.object({ ring: AccessRingSchema });
const DeviceRow = z.object({
  did: z.string(),
  device_id: z.string(),
  platform: z.string(),
  push_token: z.string(),
  updated_at: z.number(),
});

function toPolicy(row: unknown): StoredSpacePolicy {
  const r = PolicyRow.parse(row);
  if (r.kind === 'pair') {
    return StoredSpacePolicySchema.parse({
      kind: 'pair',
      ownerDid: r.owner_did,
      spaceRef: r.space_ref,
      peerDid: r.peer_did,
      allowWrite: r.allow_write === 1,
      updatedAt: r.updated_at,
    });
  }
  return StoredSpacePolicySchema.parse({
    kind: 'ring',
    ownerDid: r.owner_did,
    spaceRef: r.space_ref,
    maxRing: r.max_ring,
    allowWrite: r.allow_write === 1,
    updatedAt: r.updated_at,
  });
}

function toDevice(row: unknown): PushDevice {
  const r = DeviceRow.parse(row);
  return PushDeviceSchema.parse({
    did: r.did,
    deviceId: r.device_id,
    platform: r.platform,
    pushToken: r.push_token,
    updatedAt: r.updated_at,
  });
}

const refs = (s: string) => z.array(z.string()).parse(JSON.parse(s));

function toInvite(row: unknown): Invite {
  const r = InviteRow.parse(row);
  return InviteSchema.parse({
    issuerDid: r.issuer_did,
    bundleId: r.bundle_id,
    spaceRefs: refs(r.space_refs),
    maxUses: r.max_uses,
    uses: r.uses,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    approvalMode: r.approval_mode,
    allowVcfFallback: r.allow_vcf_fallback === 1,
  });
}

function toPending(row: unknown): PendingRequest {
  const r = PendingRow.parse(row);
  return {
    id: r.id,
    issuerDid: r.issuer_did,
    requesterDid: r.requester_did,
    bundleId: r.bundle_id,
    spaceRefs: refs(r.space_refs),
    createdAt: r.created_at,
    status: r.status,
  };
}

export class D1Store implements BrokerStore {
  constructor(private db: D1Database) {}

  async putInvite(h: string, i: Invite) {
    await this.db
      .prepare(
        `INSERT INTO invites (token_hash, issuer_did, bundle_id, space_refs, max_uses, uses, created_at, expires_at, approval_mode, allow_vcf_fallback)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(h, i.issuerDid, i.bundleId, JSON.stringify(i.spaceRefs), i.maxUses, i.uses, i.createdAt, i.expiresAt, i.approvalMode, i.allowVcfFallback ? 1 : 0)
      .run();
  }

  async getInvite(h: string) {
    const row = await this.db.prepare('SELECT * FROM invites WHERE token_hash = ?').bind(h).first();
    return row ? toInvite(row) : null;
  }

  /** A single conditional UPDATE: SQLite serialises writes, so the cap cannot be overrun. */
  async consumeInvite(h: string, now: number) {
    const row = await this.db
      .prepare('UPDATE invites SET uses = uses + 1 WHERE token_hash = ? AND uses < max_uses AND expires_at > ? RETURNING *')
      .bind(h, now)
      .first();
    return row ? toInvite(row) : null;
  }

  async allow(i: string, spaceRefs: string[], d: string, now: number) {
    if (spaceRefs.length === 0) return;
    await this.db.batch(
      spaceRefs.map((r) =>
        this.db.prepare('INSERT OR IGNORE INTO allowlist (issuer_did, space_ref, allowed_did, granted_at) VALUES (?, ?, ?, ?)').bind(i, r, d, now),
      ),
    );
  }

  async disallow(i: string, spaceRefs: string[], d: string, now: number) {
    if (spaceRefs.length === 0) return;
    await this.db.batch(
      spaceRefs.flatMap((r) => [
        this.db.prepare('DELETE FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did = ?').bind(i, r, d),
        this.db.prepare('DELETE FROM space_watches WHERE space_ref = ? AND recipient_did = ?').bind(r, d),
        this.db
          .prepare(
            `INSERT INTO revocations (issuer_did, space_ref, revoked_did, revoked_at) VALUES (?, ?, ?, ?)
             ON CONFLICT (issuer_did, space_ref, revoked_did) DO UPDATE SET revoked_at = excluded.revoked_at`,
          )
          .bind(i, r, d, now),
      ]),
    );
  }

  async revokedSince(i: string, spaceRefs: string[], d: string, since: number) {
    if (spaceRefs.length === 0) return false;
    const row = await this.db
      .prepare(
        `SELECT 1 AS ok FROM revocations
         WHERE issuer_did = ? AND revoked_did = ? AND revoked_at >= ? AND space_ref IN (${spaceRefs.map(() => '?').join(', ')}) LIMIT 1`,
      )
      .bind(i, d, since, ...spaceRefs)
      .first();
    return row !== null;
  }

  /** Called from the scheduled handler. Every invite a swept revocation could block has expired. */
  async sweepRevocations(now: number) {
    await this.db.prepare('DELETE FROM revocations WHERE revoked_at < ?').bind(now - MAX_INVITE_TTL_S * 1000).run();
  }

  async isAllowed(i: string, r: string, d: string) {
    const row = await this.db
      .prepare('SELECT 1 AS ok FROM allowlist WHERE issuer_did = ? AND space_ref = ? AND allowed_did = ?')
      .bind(i, r, d)
      .first();
    return row !== null;
  }

  async listAllowlist(issuerDid: string, query: AllowlistQuery): Promise<AllowlistEntry[]> {
    if (query.limit <= 0) return [];
    const { spaceRef, did, after } = query;
    const clauses: string[] = ['issuer_did = ?'];
    const params: unknown[] = [issuerDid];

    if (spaceRef !== undefined && did !== undefined) {
      if (after && (spaceRef < after.spaceRef || (spaceRef === after.spaceRef && did <= after.did))) return [];
      clauses.push('space_ref = ?', 'allowed_did = ?');
      params.push(spaceRef, did);
    } else if (spaceRef !== undefined) {
      if (after && spaceRef < after.spaceRef) return [];
      clauses.push('space_ref = ?');
      params.push(spaceRef);
      if (after && spaceRef === after.spaceRef) {
        clauses.push('allowed_did > ?');
        params.push(after.did);
      }
    } else if (did !== undefined) {
      clauses.push('allowed_did = ?');
      params.push(did);
      if (after) {
        clauses.push(did <= after.did ? 'space_ref > ?' : 'space_ref >= ?');
        params.push(after.spaceRef);
      }
    } else if (after) {
      clauses.push('(space_ref, allowed_did) > (?, ?)');
      params.push(after.spaceRef, after.did);
    }

    params.push(query.limit);
    const { results } = await this.db
      .prepare(
        `SELECT space_ref, allowed_did, granted_at FROM allowlist WHERE ${clauses.join(' AND ')} ORDER BY space_ref ASC, allowed_did ASC LIMIT ?`,
      )
      .bind(...params)
      .all();
    return results.map((row) => {
      const r = AllowlistRow.parse(row);
      return AllowlistEntrySchema.parse({ spaceRef: r.space_ref, did: r.allowed_did, grantedAt: r.granted_at });
    });
  }

  async putPending(p: PendingRequest) {
    await this.db
      .prepare('INSERT INTO pending_requests (id, issuer_did, requester_did, bundle_id, space_refs, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(p.id, p.issuerDid, p.requesterDid, p.bundleId, JSON.stringify(p.spaceRefs), p.createdAt, p.status)
      .run();
  }

  async getPending(id: string) {
    const row = await this.db.prepare('SELECT * FROM pending_requests WHERE id = ?').bind(id).first();
    return row ? toPending(row) : null;
  }

  async listPending(i: string) {
    const { results } = await this.db
      .prepare("SELECT * FROM pending_requests WHERE issuer_did = ? AND status = 'pending' ORDER BY created_at")
      .bind(i)
      .all();
    return results.map(toPending);
  }

  async setPendingStatus(id: string, status: 'approved' | 'denied') {
    await this.db.prepare('UPDATE pending_requests SET status = ? WHERE id = ?').bind(status, id).run();
  }

  async putSealedVcf(h: string, v: SealedVcf) {
    await this.db.prepare('INSERT INTO sealed_vcfs (token_hash, iv, ciphertext) VALUES (?, ?, ?)').bind(h, v.iv, v.ciphertext).run();
  }

  async takeSealedVcf(h: string) {
    const row = await this.db.prepare('DELETE FROM sealed_vcfs WHERE token_hash = ? RETURNING iv, ciphertext').bind(h).first();
    return row ? SealedVcfSchema.parse(row) : null;
  }

  async putWatches(watches: Watch[], now: number) {
    if (watches.length === 0) return;
    await this.db.batch(
      watches.map((w) =>
        this.db
          .prepare(
            `INSERT INTO space_watches (token_hash, space_ref, recipient_did, device_id, created_at) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (recipient_did, device_id, space_ref) DO UPDATE SET token_hash = excluded.token_hash`,
          )
          .bind(w.tokenHash, w.spaceRef, w.recipientDid, w.deviceId, now),
      ),
    );
  }

  async hasWatch(h: string, r: string) {
    return (await this.db.prepare('SELECT 1 AS ok FROM space_watches WHERE token_hash = ? AND space_ref = ?').bind(h, r).first()) !== null;
  }

  async countWatches(d: string, deviceId: string) {
    const row = await this.db
      .prepare('SELECT COUNT(*) AS count FROM space_watches WHERE recipient_did = ? AND device_id = ?')
      .bind(d, deviceId)
      .first();
    return z.object({ count: z.number().int() }).parse(row).count;
  }

  async listWatchedSpaceRefs(d: string, deviceId: string) {
    const { results } = await this.db
      .prepare('SELECT space_ref FROM space_watches WHERE recipient_did = ? AND device_id = ?')
      .bind(d, deviceId)
      .all();
    return results.map((row) => z.object({ space_ref: z.string() }).parse(row).space_ref);
  }

  async deleteWatches(d: string, deviceId: string, spaceRefs: readonly string[]) {
    if (spaceRefs.length === 0) return;
    await this.db
      .prepare(`DELETE FROM space_watches WHERE recipient_did = ? AND device_id = ? AND space_ref IN (${spaceRefs.map(() => '?').join(', ')})`)
      .bind(d, deviceId, ...spaceRefs)
      .run();
  }

  /** `changed_at` always advances, so an ack for an earlier change can't clear this one. */
  async markChanged(h: string, r: string, now: number): Promise<Watch | null> {
    const row = await this.db
      .prepare('UPDATE space_watches SET changed_at = MAX(?, COALESCE(changed_at, 0) + 1) WHERE token_hash = ? AND space_ref = ? RETURNING *')
      .bind(now, h, r)
      .first();
    if (!row) return null;
    const w = WatchRow.parse(row);
    return { tokenHash: w.token_hash, spaceRef: w.space_ref, recipientDid: w.recipient_did, deviceId: w.device_id };
  }

  async listChanges(d: string, deviceId: string, limit: number) {
    const { results } = await this.db
      .prepare('SELECT space_ref, changed_at FROM space_watches WHERE recipient_did = ? AND device_id = ? AND changed_at IS NOT NULL ORDER BY changed_at LIMIT ?')
      .bind(d, deviceId, limit)
      .all();
    return results.map((row) => {
      const r = ChangeRow.parse(row);
      return SpaceChangeSchema.parse({ spaceRef: r.space_ref, changedAt: r.changed_at });
    });
  }

  async ackChanges(d: string, deviceId: string, changes: SpaceChange[]) {
    if (changes.length === 0) return;
    await this.db.batch(
      changes.map((c) =>
        this.db
          .prepare('UPDATE space_watches SET changed_at = NULL WHERE recipient_did = ? AND device_id = ? AND space_ref = ? AND changed_at <= ?')
          .bind(d, deviceId, c.spaceRef, c.changedAt),
      ),
    );
  }

  /** Atomically clears any other account/device holding the same token before upserting. */
  async putDevice(device: PushDevice) {
    await this.db.batch([
      this.db
        .prepare('DELETE FROM push_devices WHERE push_token = ? AND NOT (did = ? AND device_id = ?)')
        .bind(device.pushToken, device.did, device.deviceId),
      this.db
        .prepare(
          `INSERT INTO push_devices (did, device_id, platform, push_token, updated_at) VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (did, device_id) DO UPDATE SET platform = excluded.platform, push_token = excluded.push_token, updated_at = excluded.updated_at`,
        )
        .bind(device.did, device.deviceId, device.platform, device.pushToken, device.updatedAt),
    ]);
  }

  async deleteDevice(did: string, deviceId: string) {
    await this.db.prepare('DELETE FROM push_devices WHERE did = ? AND device_id = ?').bind(did, deviceId).run();
  }

  async deleteDevicesByToken(pushTokens: readonly string[]) {
    if (pushTokens.length === 0) return;
    await this.db
      .prepare(`DELETE FROM push_devices WHERE push_token IN (${pushTokens.map(() => '?').join(', ')})`)
      .bind(...pushTokens)
      .run();
  }

  async getDevice(did: string, deviceId: string) {
    const row = await this.db
      .prepare('SELECT did, device_id, platform, push_token, updated_at FROM push_devices WHERE did = ? AND device_id = ?')
      .bind(did, deviceId)
      .first();
    return row ? toDevice(row) : null;
  }

  async listDevices(did: string) {
    const { results } = await this.db
      .prepare('SELECT did, device_id, platform, push_token, updated_at FROM push_devices WHERE did = ? ORDER BY device_id ASC')
      .bind(did)
      .all();
    return results.map(toDevice);
  }

  async putSpacePolicy(ownerDid: string, policy: SpacePolicy, now: number): Promise<StoredSpacePolicy> {
    const peerDid = policy.kind === 'pair' ? policy.peerDid : null;
    const maxRing = policy.kind === 'ring' ? policy.maxRing : null;
    const allowWrite = policy.allowWrite ? 1 : 0;
    await this.db
      .prepare(
        `INSERT INTO space_policies (owner_did, space_ref, kind, peer_did, max_ring, allow_write, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (owner_did, space_ref) DO UPDATE SET
           kind = excluded.kind,
           peer_did = excluded.peer_did,
           max_ring = excluded.max_ring,
           allow_write = excluded.allow_write,
           updated_at = excluded.updated_at`,
      )
      .bind(ownerDid, policy.spaceRef, policy.kind, peerDid, maxRing, allowWrite, now)
      .run();
    return { ...policy, ownerDid, updatedAt: now };
  }

  async getSpacePolicy(ownerDid: string, spaceRef: string): Promise<StoredSpacePolicy | null> {
    const row = await this.db
      .prepare('SELECT owner_did, space_ref, kind, peer_did, max_ring, allow_write, updated_at FROM space_policies WHERE owner_did = ? AND space_ref = ?')
      .bind(ownerDid, spaceRef)
      .first();
    return row ? toPolicy(row) : null;
  }

  async deleteSpacePolicy(ownerDid: string, spaceRef: string): Promise<boolean> {
    const [del] = await this.db.batch([
      this.db.prepare('DELETE FROM space_policies WHERE owner_did = ? AND space_ref = ?').bind(ownerDid, spaceRef),
      this.db.prepare('DELETE FROM space_watches WHERE space_ref = ? AND recipient_did != ?').bind(spaceRef, ownerDid),
    ]);
    return (del?.meta.changes ?? 0) > 0;
  }

  async listSpacePolicies(ownerDid: string): Promise<StoredSpacePolicy[]> {
    const { results } = await this.db
      .prepare('SELECT owner_did, space_ref, kind, peer_did, max_ring, allow_write, updated_at FROM space_policies WHERE owner_did = ? ORDER BY space_ref ASC')
      .bind(ownerDid)
      .all();
    return results.map(toPolicy);
  }

  async syncRingMembers(ownerDid: string, members: readonly RingMember[], now: number): Promise<void> {
    const { results: ringPolicyRows } = await this.db
      .prepare("SELECT space_ref, max_ring FROM space_policies WHERE owner_did = ? AND kind = 'ring'")
      .bind(ownerDid)
      .all();

    const stmts: D1PreparedStatement[] = [
      this.db.prepare('DELETE FROM ring_members WHERE owner_did = ?').bind(ownerDid),
      ...members.map((m) =>
        this.db
          .prepare('INSERT INTO ring_members (owner_did, member_did, ring, updated_at) VALUES (?, ?, ?, ?)')
          .bind(ownerDid, m.did, m.ring, now),
      ),
    ];

    for (const row of ringPolicyRows) {
      const p = z.object({ space_ref: z.string(), max_ring: AccessRingSchema }).parse(row);
      const allowedRings = ACCESS_RINGS.filter((r) => RING_RANK[r] <= RING_RANK[p.max_ring]);
      stmts.push(
        this.db
          .prepare(
            `DELETE FROM space_watches
             WHERE space_ref = ? AND recipient_did != ?
               AND recipient_did NOT IN (
                 SELECT member_did FROM ring_members WHERE owner_did = ? AND ring IN (${allowedRings.map(() => '?').join(', ')})
               )`,
          )
          .bind(p.space_ref, ownerDid, ownerDid, ...allowedRings),
      );
    }

    await this.db.batch(stmts);
  }

  async getRingMember(ownerDid: string, memberDid: string): Promise<AccessRing | null> {
    const row = await this.db
      .prepare('SELECT ring FROM ring_members WHERE owner_did = ? AND member_did = ?')
      .bind(ownerDid, memberDid)
      .first();
    return row ? RingMemberRow.parse(row).ring : null;
  }
}
