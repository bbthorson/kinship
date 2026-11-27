import { describe, expect, it } from 'vitest';
import { DECKS } from './decks';

describe('decks', () => {
  it('have unique deck ids and unique card ids within each deck', () => {
    expect(new Set(DECKS.map((d) => d.id)).size).toBe(DECKS.length);
    for (const d of DECKS) expect(new Set(d.cards.map((c) => c.id)).size).toBe(d.cards.length);
  });

  it('mix all three kinds of card in every deck', () => {
    for (const d of DECKS) expect(new Set(d.cards.map((c) => c.kind))).toEqual(new Set(['talk', 'reveal', 'guess']));
  });
});
