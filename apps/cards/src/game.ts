import {
  type Did,
  foldSeals,
  foldSharedObjects,
  type ObjectRef,
  PAIR_NSID,
  type PairRecord,
  sealAnswer,
  slotKey,
} from '@kinship/pair';
import { z } from 'zod';
import { type Card, DECKS, findCard } from './decks';
import type { PairStore, SecretStore } from './store';

/** The shared-object kind for one drawn card. Working name, like the pair NSIDs. */
export const ROUND_KIND = 'app.cards.round';

export const RoundFieldsSchema = z.object({ deck: z.string(), card: z.string() });
export const GuessAnswerSchema = z.object({ self: z.number().int().min(0), guess: z.number().int().min(0) });
export type GuessAnswer = z.infer<typeof GuessAnswerSchema>;
export const RevealAnswerSchema = z.object({ text: z.string().trim().min(1).max(2000) });
export type RevealAnswer = z.infer<typeof RevealAnswerSchema>;

/**
 * Where a round stands for the person looking at it:
 * - talk: a talk card; nothing to answer.
 * - answer: I haven't answered yet.
 * - waiting: I've answered, my partner hasn't.
 * - revealing: both answered; reveals are on their way (each device reveals its own on next open).
 * - revealed: both answers are verified and visible.
 */
export type RoundStatus = 'talk' | 'answer' | 'waiting' | 'revealing' | 'revealed';

export interface Round {
  ref: ObjectRef;
  key: string;
  deckId: string;
  card: Card;
  createdAt: string;
  createdBy: Did;
  /** Marked "we talked about it" by either partner. */
  done: boolean;
  seq: number;
  status: RoundStatus;
  partnerAnswered: boolean;
  mine?: GuessAnswer | RevealAnswer;
  theirs?: GuessAnswer | RevealAnswer;
  /** For revealed guess cards. */
  score?: { iGotIt: boolean; theyGotIt: boolean };
}

export interface PendingReveal {
  sealRkey: string;
  secretKey: string;
}

export interface GameState {
  rounds: Round[];
  /** My answers that are ready to reveal (both sealed) but not yet revealed. */
  pendingReveals: PendingReveal[];
}

type Who = Pick<PairStore, 'self' | 'partner' | 'pairId'>;

function parseAnswer(card: Card, v: unknown): GuessAnswer | RevealAnswer | undefined {
  if (card.kind === 'guess') {
    const a = GuessAnswerSchema.safeParse(v);
    return a.success && a.data.self < card.options.length && a.data.guess < card.options.length ? a.data : undefined;
  }
  if (card.kind === 'reveal') {
    const a = RevealAnswerSchema.safeParse(v);
    return a.success ? a.data : undefined;
  }
  return undefined;
}

export async function deriveGame(who: Who, records: readonly PairRecord[]): Promise<GameState> {
  const members = [who.self, who.partner] as const;
  const { objects } = foldSharedObjects(who.pairId, members, records);
  const seals = await foldSeals(who.pairId, members, records);
  const rounds: Round[] = [];
  const pendingReveals: PendingReveal[] = [];

  for (const [key, o] of objects) {
    if (o.kind !== ROUND_KIND) continue;
    const f = RoundFieldsSchema.safeParse(o.fields);
    const found = f.success ? findCard(f.data.deck, f.data.card) : undefined;
    if (!found) continue;
    const { card, deck } = found;
    const base = { ref: o.ref, key, deckId: deck.id, card, createdAt: o.createdAt, createdBy: o.ref.author, done: o.archived, seq: o.seq };

    if (card.kind === 'talk') {
      rounds.push({ ...base, status: 'talk', partnerAnswered: false });
      continue;
    }

    const slot = seals.get(slotKey(o.ref));
    const mySeal = slot?.sealed.get(who.self);
    const partnerAnswered = slot?.sealed.has(who.partner) ?? false;
    const mine = parseAnswer(card, slot?.revealed.get(who.self));
    // Never show the partner's answer unless I've committed mine.
    const theirs = mySeal ? parseAnswer(card, slot?.revealed.get(who.partner)) : undefined;

    let status: RoundStatus;
    if (!mySeal) status = 'answer';
    else if (!partnerAnswered) status = 'waiting';
    else if (mine && theirs) status = 'revealed';
    else status = 'revealing';

    if (mySeal && slot?.bothSealed && !slot.revealed.has(who.self)) {
      pendingReveals.push({ sealRkey: mySeal.rkey, secretKey: slotKey(o.ref) });
    }

    const round: Round = { ...base, status, partnerAnswered };
    if (mine) round.mine = mine;
    if (theirs) round.theirs = theirs;
    if (status === 'revealed' && card.kind === 'guess' && mine && theirs && 'guess' in mine && 'guess' in theirs) {
      round.score = { iGotIt: mine.guess === theirs.self, theyGotIt: theirs.guess === mine.self };
    }
    rounds.push(round);
  }

  rounds.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : a.key < b.key ? 1 : -1));
  return { rounds, pendingReveals };
}

/** How well each of you guessed, over revealed guess cards. */
export function loveMapScore(rounds: readonly Round[]): { mine: number; theirs: number; total: number } {
  const scored = rounds.filter((r) => r.score);
  return {
    mine: scored.filter((r) => r.score?.iGotIt).length,
    theirs: scored.filter((r) => r.score?.theyGotIt).length,
    total: scored.length,
  };
}

/** A card from this deck that hasn't been drawn yet, or undefined if the deck is used up. */
export function nextCard(deckId: string, rounds: readonly Round[], random: () => number = Math.random): Card | undefined {
  const deck = DECKS.find((d) => d.id === deckId);
  if (!deck) return undefined;
  const drawn = new Set(rounds.filter((r) => r.deckId === deckId).map((r) => r.card.id));
  const left = deck.cards.filter((c) => !drawn.has(c.id));
  return left[Math.floor(random() * left.length)];
}

export async function drawCard(store: PairStore, deckId: string, cardId: string, now: Date = new Date()): Promise<ObjectRef> {
  const { rkey } = await store.put(PAIR_NSID.object, {
    pairId: store.pairId,
    kind: ROUND_KIND,
    fields: { deck: deckId, card: cardId },
    createdAt: now.toISOString(),
  });
  return { author: store.self, rkey };
}

/** Seal my answer. The answer and salt stay in `secrets` until both have sealed. */
export async function submitAnswer(store: PairStore, secrets: SecretStore, round: Round, answer: GuessAnswer | RevealAnswer): Promise<void> {
  const value = parseAnswer(round.card, answer);
  if (!value) throw new Error('answer does not fit this card');
  const { seal, salt } = await sealAnswer({ pairId: store.pairId, author: store.self, target: round.ref, value });
  secrets.set(slotKey(round.ref), { value, salt });
  await store.put(PAIR_NSID.seal, seal);
}

/** Reveal every answer of mine whose partner has also sealed. Returns how many were written. */
export async function revealReady(store: PairStore, secrets: SecretStore, pending: readonly PendingReveal[]): Promise<number> {
  let n = 0;
  for (const p of pending) {
    const s = secrets.get(p.secretKey);
    if (!s) continue; // Sealed on another device: that device has to reveal it.
    await store.put(PAIR_NSID.unseal, { pairId: store.pairId, seal: p.sealRkey, value: s.value, salt: s.salt });
    n++;
  }
  return n;
}

export async function markDone(store: PairStore, round: Round): Promise<void> {
  await store.put(PAIR_NSID.patch, { pairId: store.pairId, target: round.ref, seq: round.seq + 1, archived: true });
}
