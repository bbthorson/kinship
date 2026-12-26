import type { AllowlistCursor, AllowlistEntry, Invite, SealedVcf, SpaceChange } from '@kinship/core';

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
  /** Marks the space changed for the device holding this token. Null if there is no such watch. */
  markChanged(tokenHash: string, spaceRef: string, now: number): Promise<Watch | null>;
  /** Pending changes, oldest first. */
  listChanges(recipientDid: string, deviceId: string, limit: number): Promise<SpaceChange[]>;
  /** Clears each change unless the space has changed again since. */
  ackChanges(recipientDid: string, deviceId: string, changes: SpaceChange[]): Promise<void>;
}

export class MemoryStore implements BrokerStore {
  private invites = new Map<string, Invite>();
  private allowed = new Map<string, { issuerDid: string; spaceRef: string; did: string; grantedAt: number }>();
  private revoked = new Map<string, number>();
  private pending = new Map<string, PendingRequest>();
  private vcfs = new Map<string, SealedVcf>();
  private watches: (Watch & { changedAt: number | null })[] = [];
  private key = (i: string, s: string, d: string) => `${i}\u0000${s}\u0000${d}`;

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
}
