import { PAIR_NSID, slotKey } from '@kinship/pair';
import { describe, expect, it } from 'vitest';
import { deriveGame, drawCard, loveMapScore, markDone, nextCard, revealReady, submitAnswer } from './game';
import { DevStore, LocalSecrets } from './store';

/** A Map-backed Storage, so two partners can share one fake "network" in tests. */
function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => { m.delete(k); },
    setItem: (k, v) => { m.set(k, v); },
  };
}

function couple() {
  const net = memoryStorage();
  const alice = new DevStore('alice', net);
  const bob = new DevStore('bob', net);
  return {
    alice, bob,
    aliceSecrets: new LocalSecrets('a:', memoryStorage()),
    bobSecrets: new LocalSecrets('b:', memoryStorage()),
  };
}

async function view(store: DevStore) {
  return deriveGame(store, await store.list());
}

describe('a guess round', () => {
  it('stays sealed until both answer, then reveals and scores', async () => {
    const c = couple();
    await drawCard(c.alice, 'inner-world', 'free-saturday');

    let a = await view(c.alice);
    const round = a.rounds[0];
    expect(round?.status).toBe('answer');
    if (!round) throw new Error('no round');

    await submitAnswer(c.alice, c.aliceSecrets, round, { self: 1, guess: 0 });
    expect((await view(c.alice)).rounds[0]?.status).toBe('waiting');

    // Bob sees the round, and that Alice answered, but not her answer.
    let b = await view(c.bob);
    expect(b.rounds[0]?.status).toBe('answer');
    expect(b.rounds[0]?.partnerAnswered).toBe(true);
    expect(b.rounds[0]?.theirs).toBeUndefined();

    const bobRound = b.rounds[0];
    if (!bobRound) throw new Error('no round');
    await submitAnswer(c.bob, c.bobSecrets, bobRound, { self: 0, guess: 1 });

    // Both sealed: each device reveals its own on next open.
    b = await view(c.bob);
    expect(b.rounds[0]?.status).toBe('revealing');
    expect(await revealReady(c.bob, c.bobSecrets, b.pendingReveals)).toBe(1);
    a = await view(c.alice);
    expect(await revealReady(c.alice, c.aliceSecrets, a.pendingReveals)).toBe(1);

    a = await view(c.alice);
    expect(a.rounds[0]?.status).toBe('revealed');
    expect(a.rounds[0]?.score).toEqual({ iGotIt: true, theyGotIt: true });
    expect(loveMapScore(a.rounds)).toEqual({ mine: 1, theirs: 1, total: 1 });
    expect(a.pendingReveals).toHaveLength(0);
  });

  it('keeps answers hidden when the partner has revealed but I have not answered', async () => {
    const c = couple();
    await drawCard(c.alice, 'dreams-ahead', 'ten-years');
    const round = (await view(c.alice)).rounds[0];
    if (!round) throw new Error('no round');
    await submitAnswer(c.alice, c.aliceSecrets, round, { text: 'By the sea' });
    // A misbehaving client reveals before Bob has answered.
    const sealRkey = (await c.alice.list()).find((r) => r.collection === PAIR_NSID.seal)?.rkey ?? '';
    const secret = c.aliceSecrets.get(slotKey(round.ref));
    await c.alice.put(PAIR_NSID.unseal, { pairId: c.alice.pairId, seal: sealRkey, value: secret?.value ?? null, salt: secret?.salt ?? '' });
    expect((await view(c.bob)).rounds[0]?.theirs).toBeUndefined();
  });

  it('refuses answers that do not fit the card', async () => {
    const c = couple();
    await drawCard(c.alice, 'inner-world', 'free-saturday');
    const round = (await view(c.alice)).rounds[0];
    if (!round) throw new Error('no round');
    await expect(submitAnswer(c.alice, c.aliceSecrets, round, { self: 9, guess: 0 })).rejects.toThrow();
  });
});

describe('talk rounds and drawing', () => {
  it('marks a talk card done for both', async () => {
    const c = couple();
    await drawCard(c.bob, 'way-back', 'traditions');
    const round = (await view(c.alice)).rounds[0];
    expect(round?.status).toBe('talk');
    if (!round) throw new Error('no round');
    await markDone(c.alice, round);
    expect((await view(c.bob)).rounds[0]?.done).toBe(true);
  });

  it("doesn't redraw a card already in play, and runs out", async () => {
    const c = couple();
    await drawCard(c.alice, 'way-back', 'traditions');
    const rounds = (await view(c.alice)).rounds;
    for (let i = 0; i < 20; i++) expect(nextCard('way-back', rounds)?.id).not.toBe('traditions');
    const all = (await import('./decks')).DECKS.find((d) => d.id === 'way-back')?.cards ?? [];
    for (const card of all) if (card.id !== 'traditions') await drawCard(c.alice, 'way-back', card.id);
    expect(nextCard('way-back', (await view(c.alice)).rounds)).toBeUndefined();
  });
});
