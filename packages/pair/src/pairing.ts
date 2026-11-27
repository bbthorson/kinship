import type { Did, PairLink } from './schema';

/**
 * What happened when we tried to read the partner's link:
 * - `found`: read it.
 * - `absent`: their space is readable but holds no link (or no link to us).
 * - `forbidden`: we've lost read access.
 * - `unreachable`: network or PDS failure. Says nothing about consent.
 */
export type PartnerLinkFetch =
  | { status: 'found'; author: Did; link: PairLink }
  | { status: 'absent' }
  | { status: 'forbidden' }
  | { status: 'unreachable' };

export type PairState =
  | { state: 'unpaired' }
  | { state: 'invited'; pairId: string; partnerDid: Did }
  | { state: 'pending'; pairId: string; partnerDid: Did }
  | { state: 'paired'; pairId: string; partnerDid: Did }
  | { state: 'stale'; pairId: string; partnerDid: Did }
  | { state: 'dissolved'; pairId: string; partnerDid: Did }
  | { state: 'mismatch'; reason: string };

export interface PairStateInput {
  self: Did;
  /** My link record, or null if I have none. */
  mine: PairLink | null;
  partner: PartnerLinkFetch;
  /** The pairId this device last saw as `paired`, from local cache. */
  lastConfirmedPairId?: string | undefined;
}

/**
 * Decide the pair's state from both sides' links (decision 0004). A failed
 * fetch never dissolves a pair. Only `absent` or `forbidden` after a
 * confirmation does.
 */
export function derivePairState({ self, mine, partner, lastConfirmedPairId }: PairStateInput): PairState {
  if (mine === null) {
    if (partner.status === 'found' && partner.link.partnerDid === self && partner.author !== self) {
      return { state: 'invited', pairId: partner.link.pairId, partnerDid: partner.author };
    }
    return { state: 'unpaired' };
  }

  if (mine.partnerDid === self) return { state: 'mismatch', reason: 'my link names myself' };
  const { pairId, partnerDid } = mine;
  const wasConfirmed = lastConfirmedPairId === pairId;

  switch (partner.status) {
    case 'found': {
      const { author, link } = partner;
      if (author !== partnerDid) return { state: 'mismatch', reason: 'partner link written by someone else' };
      if (link.partnerDid !== self) return { state: 'mismatch', reason: 'partner link names someone else' };
      if (link.pairId !== pairId) {
        // Their link to me has a different pairId. Before confirmation, they
        // may have started a separate pairing. After it, ours ended.
        return wasConfirmed ? { state: 'dissolved', pairId, partnerDid } : { state: 'mismatch', reason: 'pairId differs' };
      }
      return { state: 'paired', pairId, partnerDid };
    }
    case 'absent':
    case 'forbidden':
      return wasConfirmed ? { state: 'dissolved', pairId, partnerDid } : { state: 'pending', pairId, partnerDid };
    case 'unreachable':
      return wasConfirmed ? { state: 'stale', pairId, partnerDid } : { state: 'pending', pairId, partnerDid };
  }
}

/** The pairIds whose shared objects should be shown as live (not history). */
export function livePairId(s: PairState): string | null {
  return s.state === 'paired' || s.state === 'stale' ? s.pairId : null;
}
