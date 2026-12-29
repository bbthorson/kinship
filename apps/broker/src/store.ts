import {
  type AccessRing,
  type AllowlistCursor,
  type AllowlistEntry,
  evaluateSpacePolicy,
  type Invite,
  type PushDevice,
  type RingMember,
  type SealedVcf,
  type SpaceChange,
  type SpacePolicy,
  type StoredSpacePolicy,
} from '@kinship/core';

export interface PendingRequest {
  id: string;
  issuerDid: string;
  requesterDid: string;
  bundleId: string;
  spaceRefs: string[];
  createdAt: number;
  status: 'pending' | 'approved' | 'denied';
}

/** One device's registration for one space. */
export interface Watch {
  tokenHash: string;
  spaceRef: string;
  recipientDid: string;
  deviceId: string;
}

export interface AllowlistQuery {
  spaceRef?: string;
  did?: string;
  after?: AllowlistCursor;
  limit: number;
}

const codeUnitCmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Persistence port. `consumeInvite` MUST be atomic: a 1-use code redeemed by
 * two phones at once yields exactly one success (PRD § 3.1).
 */
export interface BrokerStore {
  putInvite(tokenHash: string, invite: Invite): Promise<void>;
  getInvite(tokenHash: string): Promise<Invite | null>;
  /** Increment uses iff unexpired and under cap. Returns the invite on success, null otherwise. */
  consumeInvite(tokenHash: string, now: number): Promise<Invite | null>;
  allow(issuerDid: string, spaceRefs: string[], allowedDid: string, now: number): Promise<void>;
  /** Also drops the recipient's watches on those spaces and records the revocation, in the same transaction. */
  disallow(issuerDid: string, spaceRefs: string[], allowedDid: string, now: number): Promise<void>;
  /** Whether the issuer revoked any of these spaces from `did` at or after `since`. */
  revokedSince(issuerDid: string, spaceRefs: string[], did: string, since: number): Promise<boolean>;
  isAllowed(issuerDid: string, spaceRef: string, did: string): Promise<boolean>;
  /** Returns active allowlist entries for `issuerDid`, ordered deterministically by `(spaceRef ASC, did ASC)`. */
  listAllowlist(issuerDid: string, query: AllowlistQuery): Promise<AllowlistEntry[]>;
  putPending(req: PendingRequest): Promise<void>;
  getPending(id: string): Promise<PendingRequest | null>;
  listPending(issuerDid: string): Promise<PendingRequest[]>;
  setPendingStatus(id: string, status: 'approved' | 'denied'): Promise<void>;
  putSealedVcf(tokenHash: string, vcf: SealedVcf): Promise<void>;
  /** Return and delete in one step, so only one reader ever gets it. */
  takeSealedVcf(tokenHash: string): Promise<SealedVcf | null>;
  /** Replaces the device's token for each space, keeping any pending change. */
  putWatches(watches: Watch[], now: number): Promise<void>;
  hasWatch(tokenHash: string, spaceRef: string): Promise<boolean>;
  countWatches(recipientDid: string, deviceId: string): Promise<number>;
  listWatchedSpaceRefs(recipientDid: string, deviceId: string): Promise<string[]>;
  deleteWatches(recipientDid: string, deviceId: string, spaceRefs: readonly string[]): Promise<void>;
  /** Marks the space changed for the device holding this token. Null if there is no such watch. */
  markChanged(tokenHash: string, spaceRef: string, now: number): Promise<Watch | null>;
  /** Pending changes, oldest first. */
  listChanges(recipientDid: string, deviceId: string, limit: number): Promise<SpaceChange[]>;
  /** Clears each change unless the space has changed again since. */
  ackChanges(recipientDid: string, deviceId: string, changes: SpaceChange[]): Promise<void>;
  /** Upserts a device push token, removing any other row holding the same token. */
  putDevice(device: PushDevice): Promise<void>;
  deleteDevice(did: string, deviceId: string): Promise<void>;
  deleteDevicesByToken(pushTokens: readonly string[]): Promise<void>;
  getDevice(did: string, deviceId: string): Promise<PushDevice | null>;
  /** Devices for `did`, ordered by `deviceId ASC`. */
  listDevices(did: string): Promise<PushDevice[]>;
  /** Upserts a composable `pair` or `ring` policy for an authority's space. */
  putSpacePolicy(ownerDid: string, policy: SpacePolicy, now: number): Promise<StoredSpacePolicy>;
  getSpacePolicy(ownerDid: string, spaceRef: string): Promise<StoredSpacePolicy | null>;
  /** Deletes a policy and drops non-owner watches on that space. Returns true if a policy existed. */
  deleteSpacePolicy(ownerDid: string, spaceRef: string): Promise<boolean>;
  /** Policies for `ownerDid`, ordered by `spaceRef ASC`. */
  listSpacePolicies(ownerDid: string): Promise<StoredSpacePolicy[]>;
  /** Replaces `ownerDid`'s ring projection atomically and drops watches that lost ring access. */
  syncRingMembers(ownerDid: string, members: readonly RingMember[], now: number): Promise<void>;
  getRingMember(ownerDid: string, memberDid: string): Promise<AccessRing | null>;
}

export class MemoryStore implements BrokerStore {
  private invites = new Map<string, Invite>();
  private allowed = new Map<string, { issuerDid: string; spaceRef: string; did: string; grantedAt: number }>();
  private revoked = new Map<string, number>();
  private pending = new Map<string, PendingRequest>();
  private vcfs = new Map<string, SealedVcf>();
  private watches: (Watch & { changedAt: number | null })[] = [];
  private devices = new Map<string, PushDevice>();
  private policies = new Map<string, StoredSpacePolicy>();
  private rings = new Map<string, Map<string, AccessRing>>();
  private key = (i: string, s: string, d: string) => `${i}\u0000${s}\u0000${d}`;
  private deviceKey = (did: string, deviceId: string) => `${did}\u0000${deviceId}`;
  private policyKey = (ownerDid: string, spaceRef: string) => `${ownerDid}\u0000${spaceRef}`;

  async putInvite(h: string, inv: Invite) { this.invites.set(h, { ...inv }); }
  async getInvite(h: string) { return this.invites.get(h) ?? null; }
  async consumeInvite(h: string, now: number) {
    const inv = this.invites.get(h);
    if (!inv || inv.expiresAt <= now || inv.uses >= inv.maxUses) return null;
    inv.uses++;
    return { ...inv };
  }
  async allow(i: string, refs: string[], d: string, now: number) {
    for (const r of refs) {
      const k = this.key(i, r, d);
      if (!this.allowed.has(k)) this.allowed.set(k, { issuerDid: i, spaceRef: r, did: d, grantedAt: now });
    }
  }
  async disallow(i: string, refs: string[], d: string, now: number) {
    for (const r of refs) {
      this.allowed.delete(this.key(i, r, d));
      this.revoked.set(this.key(i, r, d), now);
    }
    this.watches = this.watches.filter((w) => !(w.recipientDid === d && refs.includes(w.spaceRef)));
  }
  async revokedSince(i: string, refs: string[], d: string, since: number) {
    return refs.some((r) => (this.revoked.get(this.key(i, r, d)) ?? -1) >= since);
  }
  async isAllowed(i: string, r: string, d: string) { return this.allowed.has(this.key(i, r, d)); }
  async listAllowlist(issuerDid: string, query: AllowlistQuery): Promise<AllowlistEntry[]> {
    if (query.limit <= 0) return [];
    const { spaceRef, did, after } = query;
    return [...this.allowed.values()]
      .filter((e) => {
        if (e.issuerDid !== issuerDid) return false;
        if (spaceRef !== undefined && e.spaceRef !== spaceRef) return false;
        if (did !== undefined && e.did !== did) return false;
        if (after) {
          const spaceCmp = codeUnitCmp(e.spaceRef, after.spaceRef);
          if (spaceCmp < 0 || (spaceCmp === 0 && codeUnitCmp(e.did, after.did) <= 0)) return false;
        }
        return true;
      })
      .sort((a, b) => codeUnitCmp(a.spaceRef, b.spaceRef) || codeUnitCmp(a.did, b.did))
      .slice(0, query.limit)
      .map((e) => ({ spaceRef: e.spaceRef, did: e.did, grantedAt: e.grantedAt }));
  }
  async putPending(req: PendingRequest) { this.pending.set(req.id, { ...req }); }
  async getPending(id: string) { return this.pending.get(id) ?? null; }
  async listPending(i: string) { return [...this.pending.values()].filter((p) => p.issuerDid === i && p.status === 'pending'); }
  async setPendingStatus(id: string, status: 'approved' | 'denied') {
    const p = this.pending.get(id);
    if (p) p.status = status;
  }
  async putSealedVcf(h: string, v: SealedVcf) { this.vcfs.set(h, { ...v }); }
  async takeSealedVcf(h: string) {
    const v = this.vcfs.get(h) ?? null;
    this.vcfs.delete(h);
    return v;
  }
  async putWatches(watches: Watch[]) {
    for (const w of watches) {
      const old = this.watches.find((o) => o.recipientDid === w.recipientDid && o.deviceId === w.deviceId && o.spaceRef === w.spaceRef);
      if (old) old.tokenHash = w.tokenHash;
      else this.watches.push({ ...w, changedAt: null });
    }
  }
  async hasWatch(h: string, r: string) { return this.watches.some((w) => w.tokenHash === h && w.spaceRef === r); }
  async countWatches(d: string, deviceId: string) {
    return this.watches.filter((w) => w.recipientDid === d && w.deviceId === deviceId).length;
  }
  async listWatchedSpaceRefs(d: string, deviceId: string) {
    return this.watches.filter((w) => w.recipientDid === d && w.deviceId === deviceId).map((w) => w.spaceRef);
  }
  async deleteWatches(d: string, deviceId: string, spaceRefs: readonly string[]) {
    const doomed = new Set(spaceRefs);
    this.watches = this.watches.filter((w) => !(w.recipientDid === d && w.deviceId === deviceId && doomed.has(w.spaceRef)));
  }
  async markChanged(h: string, r: string, now: number) {
    const w = this.watches.find((o) => o.tokenHash === h && o.spaceRef === r);
    if (!w) return null;
    w.changedAt = Math.max(now, (w.changedAt ?? 0) + 1);
    const { changedAt: _, ...watch } = w;
    return watch;
  }
  async listChanges(d: string, deviceId: string, limit: number) {
    return this.watches
      .flatMap((w) => (w.recipientDid === d && w.deviceId === deviceId && w.changedAt !== null ? [{ spaceRef: w.spaceRef, changedAt: w.changedAt }] : []))
      .sort((a, b) => a.changedAt - b.changedAt)
      .slice(0, limit);
  }
  async ackChanges(d: string, deviceId: string, changes: SpaceChange[]) {
    for (const c of changes) {
      const w = this.watches.find((o) => o.recipientDid === d && o.deviceId === deviceId && o.spaceRef === c.spaceRef);
      if (w?.changedAt != null && w.changedAt <= c.changedAt) w.changedAt = null;
    }
  }
  async putDevice(device: PushDevice) {
    for (const [k, existing] of this.devices) {
      if (existing.pushToken === device.pushToken && !(existing.did === device.did && existing.deviceId === device.deviceId)) {
        this.devices.delete(k);
      }
    }
    this.devices.set(this.deviceKey(device.did, device.deviceId), { ...device });
  }
  async deleteDevice(did: string, deviceId: string) {
    this.devices.delete(this.deviceKey(did, deviceId));
  }
  async deleteDevicesByToken(pushTokens: readonly string[]) {
    if (pushTokens.length === 0) return;
    const doomed = new Set(pushTokens);
    for (const [k, existing] of this.devices) {
      if (doomed.has(existing.pushToken)) this.devices.delete(k);
    }
  }
  async getDevice(did: string, deviceId: string) {
    const found = this.devices.get(this.deviceKey(did, deviceId));
    return found ? { ...found } : null;
  }
  async listDevices(did: string) {
    return [...this.devices.values()]
      .filter((d) => d.did === did)
      .sort((a, b) => codeUnitCmp(a.deviceId, b.deviceId))
      .map((d) => ({ ...d }));
  }
  async putSpacePolicy(ownerDid: string, policy: SpacePolicy, now: number): Promise<StoredSpacePolicy> {
    const stored: StoredSpacePolicy = { ...policy, ownerDid, updatedAt: now };
    this.policies.set(this.policyKey(ownerDid, policy.spaceRef), stored);
    return { ...stored };
  }
  async getSpacePolicy(ownerDid: string, spaceRef: string): Promise<StoredSpacePolicy | null> {
    const found = this.policies.get(this.policyKey(ownerDid, spaceRef));
    return found ? { ...found } : null;
  }
  async deleteSpacePolicy(ownerDid: string, spaceRef: string): Promise<boolean> {
    const existed = this.policies.delete(this.policyKey(ownerDid, spaceRef));
    if (existed) {
      this.watches = this.watches.filter((w) => !(w.spaceRef === spaceRef && w.recipientDid !== ownerDid));
    }
    return existed;
  }
  async listSpacePolicies(ownerDid: string): Promise<StoredSpacePolicy[]> {
    return [...this.policies.values()]
      .filter((p) => p.ownerDid === ownerDid)
      .sort((a, b) => codeUnitCmp(a.spaceRef, b.spaceRef))
      .map((p) => ({ ...p }));
  }
  async syncRingMembers(ownerDid: string, members: readonly RingMember[], _now: number): Promise<void> {
    const next = new Map<string, AccessRing>();
    for (const m of members) next.set(m.did, m.ring);
    this.rings.set(ownerDid, next);

    const ringPolicies = new Map<string, StoredSpacePolicy>();
    for (const p of this.policies.values()) {
      if (p.ownerDid === ownerDid && p.kind === 'ring') ringPolicies.set(p.spaceRef, p);
    }
    if (ringPolicies.size === 0) return;
    this.watches = this.watches.filter((w) => {
      if (w.recipientDid === ownerDid) return true;
      const policy = ringPolicies.get(w.spaceRef);
      if (!policy) return true;
      return evaluateSpacePolicy(policy, w.recipientDid, next.get(w.recipientDid)).read;
    });
  }
  async getRingMember(ownerDid: string, memberDid: string): Promise<AccessRing | null> {
    return this.rings.get(ownerDid)?.get(memberDid) ?? null;
  }
}
