import type { LinkedAccount, VaultContact, VaultGround } from '@kinship/core';
import { checkPromotion, DAY_MS, type DunbarEvent, foldRelationships, type InteractionKind, type Relationship, type Ring, type Score, sortedByTid, suggestFrom, type Suggestion } from '@kinship/dunbar';
import type { ContactSummary } from '../contacts/model';
import { afterMerge, groupBy, type Matches, matchPeople } from './match';
import { algorithm, interactions, NOT_NOW_DAYS, RING_RHYTHMS, suggester } from './setup';

export type Talk = Extract<DunbarEvent, { type: 'interaction' }>;

export interface Person {
  /** Kinship's id. */
  id: string;
  contact: ContactSummary;
  ring: Ring;
  /** What the friendship runs on, the main one first. */
  grounds: VaultGround[];
  score: Score | undefined;
  /** When Kinship first heard about them. */
  since: number;
  /** Set by "Not now", until it's over. */
  snoozed: boolean;
  /** Never fades and never suggested, from `evergreen_set`. */
  evergreen: boolean;
  /** This person's own usual gap in days, from `half_life_set`, overriding label and ring. */
  rhythmDays: number | undefined;
  lastTalkedAt: number | undefined;
  next: string | undefined;
  account: LinkedAccount | undefined;
  messageWith: string | undefined;
  /** Newest first. */
  talks: Talk[];
}

export type EffectiveRhythm =
  | { kind: 'evergreen' }
  | { kind: 'person'; days: number }
  | { kind: 'ground'; days: number; groundName: string }
  | { kind: 'ring'; days: number; ring: Exclude<Ring, 'dormant'> };

/** Which rhythm governs this person, matching the cadence algorithm's precedence. */
export function effectiveRhythm(p: Pick<Person, 'ring' | 'evergreen' | 'rhythmDays' | 'grounds'>): EffectiveRhythm | undefined {
  if (p.ring === 'dormant') return undefined;
  if (p.evergreen) return { kind: 'evergreen' };
  if (p.rhythmDays !== undefined) return { kind: 'person', days: p.rhythmDays };
  const main = p.grounds[0];
  if (main?.rhythmDays !== undefined) return { kind: 'ground', days: main.rhythmDays, groundName: main.name };
  return { kind: 'ring', days: RING_RHYTHMS[p.ring], ring: p.ring };
}

export interface Journal {
  matches: Matches;
  relationships: Map<string, Relationship>;
  /** By phone contact id. */
  people: Map<string, Person>;
  /** Who to get in touch with, best first. */
  suggestions: (Pick<Suggestion, 'reason' | 'ways'> & { person: Person })[];
}

/**
 * When two contacts are merged, only the first introduction counts. A later one
 * says nothing about closeness, and would move someone out of their ring.
 */
function withoutIntroductions(events: readonly DunbarEvent[], { canonical }: Matches): DunbarEvent[] {
  const seen = new Set<string>();
  const met = new Set<string>();
  return events.filter((e) => {
    const id = canonical.get(e.contactId) ?? e.contactId;
    const introduction = !seen.has(e.contactId) && e.type === 'tier_set' && e.ring === 'dormant';
    const drop = introduction && met.has(id);
    seen.add(e.contactId);
    met.add(id);
    return !drop;
  });
}

export function buildJournal(people: readonly VaultContact[], stored: readonly DunbarEvent[], contacts: readonly ContactSummary[], now: number, allGrounds: readonly VaultGround[] = []): Journal {
  const matches = matchPeople(people, contacts);
  const events = withoutIntroductions(sortedByTid(stored), matches).map((e) => ({ ...e, contactId: matches.canonical.get(e.contactId) ?? e.contactId }));
  const relationships = foldRelationships(events);
  const talks = new Map<string, Talk[]>();
  for (const e of events) if (e.type === 'interaction') talks.set(e.contactId, [...(talks.get(e.contactId) ?? []), e]);

  const records = groupBy([...people].sort((a, b) => b.updatedAt - a.updatedAt), (p) => [matches.canonical.get(p.id) ?? p.id]);

  const groundById = new Map(allGrounds.map((g) => [g.id, g]));
  const groundsOf = new Map([...records].map(([id, same]) => [id, (same.find((p) => p.grounds?.some((g) => groundById.has(g)))?.grounds ?? []).flatMap((g) => groundById.get(g) ?? [])]));
  const mainGrounds = new Map([...groundsOf].flatMap(([id, [main]]) => (main ? [[id, main] as const] : [])));
  const { scores } = algorithm.fold(events, { now, interactions, grounds: mainGrounds });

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
      grounds: groundsOf.get(id) ?? [],
      score: scores.get(id),
      since: r?.firstSeenAt ?? now,
      snoozed: r?.snoozedUntil != null && now < r.snoozedUntil,
      evergreen: r?.evergreen ?? false,
      rhythmDays: r?.customHalfLifeDays ?? undefined,
      lastTalkedAt: r?.lastInteractionAt ?? undefined,
      // Contacts merged on the phone share these. The newest one wins.
      next: records.get(id)?.find((p) => p.next)?.next,
      account: records.get(id)?.find((p) => p.account)?.account,
      messageWith: records.get(id)?.find((p) => p.messageWith)?.messageWith,
      talks: (talks.get(id) ?? []).sort((a, b) => b.at - a.at),
    };
    byContact.set(contact.id, person);
    byId.set(id, person);
  }

  const findable = new Map([...relationships].filter(([id]) => byId.has(id)));
  const suggestions = suggestFrom(suggester, { relationships: findable, events, interactions, grounds: mainGrounds, now }).flatMap(({ contactId, reason, ways }) => {
    const person = byId.get(contactId);
    return person ? [{ person, reason, ways }] : [];
  });
  return { matches, relationships, people: byContact, suggestions };
}

/** Who a merged contact will be in Kinship, worked out by merging them here first. Undefined if Kinship knows none of them. */
export function personAfterMerge(data: { people: readonly VaultContact[]; events: readonly DunbarEvent[]; grounds: readonly VaultGround[] }, contacts: readonly ContactSummary[], ids: readonly string[], merged: ContactSummary, now: number): Person | undefined {
  const { contactOf } = matchPeople(data.people, contacts);
  const people = data.people.map((p) => (ids.includes(contactOf.get(p.id)?.id ?? '') ? afterMerge(p, merged) : p));
  return buildJournal(people, data.events, [...contacts.filter((c) => !ids.includes(c.id)), merged], now, data.grounds).people.get(merged.id);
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
  return [{ type: 'snooze', days: NOT_NOW_DAYS, contactId, at: now }];
}

export function planRhythm(rels: ReadonlyMap<string, Relationship>, contactId: string, days: number | null, now: number): EventDraft[] {
  const r = rels.get(contactId);
  const clearEvergreen = r?.evergreen === true;
  const changeDays = (r?.customHalfLifeDays ?? null) !== days;
  if (!clearEvergreen && !changeDays) return [];
  const events: EventDraft[] = [...introduce(rels, contactId, now)];
  if (clearEvergreen) events.push({ type: 'evergreen_set', evergreen: false, contactId, at: now });
  if (changeDays) events.push({ type: 'half_life_set', days, contactId, at: now });
  return events;
}

export function planEvergreen(rels: ReadonlyMap<string, Relationship>, contactId: string, evergreen: boolean, now: number): EventDraft[] {
  if ((rels.get(contactId)?.evergreen ?? false) === evergreen) return [];
  return [...introduce(rels, contactId, now), { type: 'evergreen_set', evergreen, contactId, at: now }];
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
