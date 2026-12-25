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

/** From the back: what each bed holds, its rows, and how big its plants are. */
const BEDS: readonly { rings: readonly Ring[]; perRow: number; rows: readonly number[]; scale: number }[] = [
  { rings: ['affinity', 'clan'], perRow: 13, rows: [148, 168, 188, 208], scale: 0.17 },
  { rings: ['sympathy'], perRow: 8, rows: [252, 286], scale: 0.34 },
  { rings: ['support'], perRow: 5, rows: [398], scale: 0.72 },
];

/**
 * Where everyone stands. Closeness is how near the front (decision 0010).
 * People keep the order they were planted in, so nobody swaps places on their own.
 * The back holds about as many as the rings do; the garden list always has everyone.
 */
export function layOut(people: readonly Person[]): Spot[] {
  const planted = [...people].sort((a, b) => a.since - b.since || (a.id < b.id ? -1 : 1));
  return BEDS.flatMap(({ rings, perRow, rows, scale }) => {
    const front = rows.length === 1;
    const bed = planted.filter((p) => rings.includes(p.ring)).slice(0, perRow * rows.length);
    // Few enough for one row get the row nearest the front.
    const used = rows.slice(-Math.max(1, Math.ceil(bed.length / perRow)));
    const each = Math.ceil(bed.length / used.length);
    return used.flatMap((y, r) => {
      const row = bed.slice(r * each, (r + 1) * each);
      const gap = Math.min(front ? FRONT_GAP : 60, (front ? 355 : SCENE.width) / Math.max(row.length, 1));
      // So plants don't stand right behind each other.
      const stagger = used.length > 1 ? (r % 2 ? gap : -gap) / 4 : 0;
      return row.map((person, i) => ({
        person,
        x: SCENE.width / 2 + (i - (row.length - 1) / 2) * gap + stagger,
        y: y + (i % 2 ? (front ? 14 : 5) : 0),
        scale,
        front,
      }));
    });
  });
}
