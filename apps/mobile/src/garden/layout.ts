import type { Ring } from '@kinship/dunbar';
import type { Person } from '../journal/journal';

/** The scene is drawn this wide and stretched to the screen. */
export const SCENE = { width: 390, height: 440 };
/** Its height with nobody in the front bed, so there's no empty ground to scroll past. */
export const NO_FRONT_HEIGHT = 318;
/** How much sky and hill to leave out while there's only a front bed, as in a new garden. */
export const NO_BACK_TOP = 110;

/** The furthest apart people in the front bed stand. */
const FRONT_GAP = 110;

export interface Spot {
  person: Person;
  x: number;
  y: number;
  scale: number;
  /** The front bed, where people are named. */
  front: boolean;
}

/** The circles, from the back. */
const CIRCLES: readonly (readonly Ring[])[] = [['affinity', 'clan'], ['sympathy'], ['support']];

/** From the back: how many fit in a row, where the rows are, and how big the plants are. */
const BEDS: readonly { perRow: number; rows: readonly number[]; scale: number }[] = [
  { perRow: 13, rows: [148, 168, 188, 208], scale: 0.17 },
  { perRow: 8, rows: [252, 286], scale: 0.34 },
  { perRow: 5, rows: [398], scale: 0.72 },
];
const FRONT = BEDS.length - 1;

/**
 * Which bed each circle stands in. Usually its own, but a few people alone on
 * the far hill are only specks, so circles move up while the beds in front of
 * them are empty and have room.
 */
function bedsFor(sizes: readonly number[]): number[] {
  const beds: number[] = [];
  let free = FRONT;
  for (let c = sizes.length - 1; c >= 0; c--) {
    const size = sizes[c] ?? 0;
    let bed = free;
    while (bed > c && size > (BEDS[bed]?.perRow ?? 0) * (BEDS[bed]?.rows.length ?? 0)) bed--;
    beds[c] = bed;
    if (size > 0) free = bed - 1;
  }
  return beds;
}

/**
 * Where everyone stands. Closeness is how near the front (decision 0010).
 * People keep the order they were planted in, so nobody swaps places on their own.
 * The back holds about as many as the rings do; the garden list always has everyone.
 */
export function layOut(people: readonly Person[]): Spot[] {
  const planted = [...people].sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  const circles = CIRCLES.map((rings) => planted.filter((p) => rings.includes(p.ring)));
  const beds = bedsFor(circles.map((c) => c.length));
  return circles.flatMap((circle, c) => {
    const bedIndex = beds[c] ?? c;
    const bed = BEDS[bedIndex];
    if (!bed || circle.length === 0) return [];
    const { perRow, rows, scale } = bed;
    const front = bedIndex === FRONT;
    const shown = circle.slice(0, perRow * rows.length);
    // Few enough for one row get the row nearest the front.
    const used = rows.slice(-Math.ceil(shown.length / perRow));
    const each = Math.ceil(shown.length / used.length);
    return used.flatMap((y, r) => {
      const row = shown.slice(r * each, (r + 1) * each);
      const gap = Math.min(front ? FRONT_GAP : 60, (front ? 355 : SCENE.width) / each);
      // So plants don't stand right behind each other.
      const stagger = used.length > 1 ? (r % 2 ? gap : -gap) / 4 : 0;
      return row.map((person, i) => ({
        person,
        x: SCENE.width / 2 + (i - (each - 1) / 2) * gap + stagger,
        y: y + (i % 2 ? (front ? 14 : 5) : 0),
        scale,
        front,
      }));
    });
  });
}
