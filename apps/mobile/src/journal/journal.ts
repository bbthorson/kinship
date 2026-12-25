import type { VaultContact } from '@kinship/core';
import { builtInCatalog, cadenceAlgorithm, checkPromotion, DAY_MS, type DunbarEvent, foldRelationships, gardenWalk, type InteractionKind, type Relationship, type Ring, sortedByTid } from '@kinship/dunbar';
import type { ContactSummary } from '../contacts/model';
import { type Matches, matchPeople } from './match';

export const RING_LABELS: Record<Ring, string> = { support: 'Closest', sympathy: 'Close friends', affinity: 'Friends', clan: 'Wider circle', dormant: 'Not in a ring' };
/** The rings offered when choosing. `clan` only fills with people moved out of a full ring. */
export const CHOOSABLE_RINGS = ['support', 'sympathy', 'affinity', 'dormant'] as const satisfies readonly Ring[];

export const TALK_KINDS = ['call_long', 'dm_thread', 'in_person'] as const satisfies readonly InteractionKind[];
export const TALK_LABELS: Record<InteractionKind, string> = { call_long: 'Called', dm_thread: 'Messaged', in_person: 'Met up', atproto_reply: 'Replied on Bluesky', atproto_like: 'Liked a post' };

export type Talk = Extract<DunbarEvent, { type: 'interaction' }>;

export interface Person {
  /** Kinship's id. */
  id: string;
  contact: ContactSummary;
  ring: Ring;
  lastTalkedAt: number | undefined;
  next: string | undefined;
  /** Newest first. */
  talks: Talk[];
}

export interface Journal {
  matches: Matches;
  relationships: Map<string, Relationship>;
  /** By phone contact id. */
  people: Map<string, Person>;
  /** Who to suggest saying hello to, inner rings first. */
  hello: Person[];
}

// "How long since you talked", with no score to watch (decision 0001).
const chosen = builtInCatalog.instantiate({ algorithmId: cadenceAlgorithm.id });
const algorithm = chosen.ok ? chosen.algorithm : chosen.fallback;

export function buildJournal(people: readonly VaultContact[], stored: readonly DunbarEvent[], contacts: readonly ContactSummary[], now: number): Journal {
  const matches = matchPeople(people, contacts);
  const events = sortedByTid(stored).map((e) => ({ ...e, contactId: matches.canonical.get(e.contactId) ?? e.contactId }));
  const relationships = foldRelationships(events);
  const talks = new Map<string, Talk[]>();
  for (const e of events) if (e.type === 'interaction') talks.set(e.contactId, [...(talks.get(e.contactId) ?? []), e]);

  const notes = new Map<string, VaultContact>();
  for (const p of people) {
    const id = matches.canonical.get(p.id) ?? p.id;
    const other = notes.get(id);
    if (p.next && (!other || p.updatedAt > other.updatedAt)) notes.set(id, p);
  }

  const byContact = new Map<string, Person>();
  const byId = new Map<string, Person>();
  for (const id of new Set(matches.canonical.values())) {
    const contact = matches.contactOf.get(id);
    if (!contact) continue;
    const r = relationships.get(id);
    const person: Person = {
      id,
      contact,
      ring: r?.ring ?? 'dormant',
      lastTalkedAt: r?.lastInteractionAt ?? undefined,
      next: notes.get(id)?.next,
      talks: (talks.get(id) ?? []).sort((a, b) => b.at - a.at),
    };
    byContact.set(contact.id, person);
    byId.set(id, person);
  }

  const findable = new Map([...relationships].filter(([id]) => byId.has(id)));
  const walk = gardenWalk(findable, algorithm.fold(events, { now }).scores, now);
  return { matches, relationships, people: byContact, hello: walk.flatMap((w) => byId.get(w.relationship.contactId) ?? []) };
}

type Draft<E = DunbarEvent> = E extends DunbarEvent ? Omit<E, 'tid'> : never;
export type EventDraft = Draft;

/**
 * Anyone Kinship first hears about starts outside the rings. Without this the
 * engine would put them in its outermost ring and start suggesting them.
 */
function introduce(rels: ReadonlyMap<string, Relationship>, contactId: string, now: number): EventDraft[] {
  return rels.has(contactId) ? [] : [{ type: 'tier_set', ring: 'dormant', contactId, at: now }];
}

export function planTalk(rels: ReadonlyMap<string, Relationship>, contactId: string, kind: InteractionKind, at: number, now: number): EventDraft[] {
  return [...introduce(rels, contactId, now), { type: 'interaction', kind, contactId, at }];
}

export function planSnooze(contactId: string, now: number): EventDraft[] {
  return [{ type: 'snooze', days: 7, contactId, at: now }];
}

export type RingPlan = { ok: true; events: EventDraft[] } | { ok: false; reason: 'full' };

export function planRing(rels: ReadonlyMap<string, Relationship>, contactId: string, ring: Ring, now: number, moveOut?: string): RingPlan {
  const known = new Map(rels);
  for (const e of foldRelationships([{ type: 'tier_set', ring: 'dormant', contactId, at: now, tid: '' }]).values()) if (!known.has(contactId)) known.set(contactId, e);
  const check = checkPromotion(known, contactId, ring, moveOut);
  if (!check.ok) return { ok: false, reason: 'full' };
  const moved: EventDraft[] = check.repot ? [{ type: 'tier_set', ring: check.repot.to, contactId: check.repot.contactId, at: now }] : [];
  return { ok: true, events: [...moved, { type: 'tier_set', ring, contactId, at: now }] };
}

/** Everyone holding a place in a ring, by name, including people missing from the phone's contacts. */
export function ringMembers(j: Journal, people: readonly VaultContact[], ring: Ring): { id: string; name: string }[] {
  const saved = new Map(people.map((p) => [p.id, p.name]));
  return [...j.relationships.values()]
    .filter((r) => r.ring === ring)
    .map((r) => ({ id: r.contactId, name: j.matches.contactOf.get(r.contactId)?.displayName ?? saved.get(r.contactId) ?? 'Someone no longer in your contacts' }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export const isSameDay = (a: number, b: number): boolean => startOfDay(a) === startOfDay(b);

const startOfDay = (t: number): number => {
  const d = new Date(t);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
};

/** "today", "yesterday", "on Sunday", "12 days ago", "in November", "in March 2025". */
export function describeWhen(at: number, now: number, locale?: string): string {
  const days = Math.round((startOfDay(now) - startOfDay(at)) / DAY_MS);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  const date = new Date(at);
  if (days < 7) return `on ${date.toLocaleDateString(locale, { weekday: 'long' })}`;
  if (days < 31) return `${days} days ago`;
  const thisYear = date.getFullYear() === new Date(now).getFullYear() || days < 300;
  return `in ${date.toLocaleDateString(locale, { month: 'long', ...(thisYear ? {} : { year: 'numeric' }) })}`;
}
