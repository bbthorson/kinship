import type { Flower, Shape } from './flowers';
import type { PlantColors } from './palette';

/** How much of a history you've logged together. Time apart never lowers it. */
export type Stage = 1 | 2 | 3 | 4;
/** How recent things are, by the scoring algorithm's opinion. */
export type Season = 'bloom' | 'green' | 'rest';

export interface PlantVisual {
  flower: Flower;
  stage: Stage;
  season: Season;
  mulched?: boolean;
  birthday?: boolean;
}

/**
 * Turns a plant into a handful of colored paths. The coordinates are worked out
 * here, not with nested SVG groups, so shapes of one color become one path and
 * a garden of seventy stays light.
 *
 * Shapes use only M, L, C and Z with absolute "x y" pairs, which is what lets
 * `place` move them. A plant stands at 0 0 and grows up to about 190 high.
 */
export interface Layer {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}

/** a c e / b d f, as in SVG's matrix(). */
type Matrix = readonly [number, number, number, number, number, number];

const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const move = (x: number, y: number): Matrix => [1, 0, 0, 1, x, y];
const scale = (x: number, y = x): Matrix => [x, 0, 0, y, 0, 0];
const turn = (degrees: number): Matrix => {
  const r = (degrees * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
};
const chain = (...ms: Matrix[]): Matrix => ms.reduce(times);

const round = (n: number): number => Math.round(n * 100) / 100;
export const place = (m: Matrix, d: string): string =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => `${round(m[0] * +x + m[2] * +y + m[4])} ${round(m[1] * +x + m[3] * +y + m[5])}`);

const K = 0.5523;
const oval = (cx: number, cy: number, rx: number, ry = rx): string => {
  const at = (x: number, y: number) => `${round(cx + x * rx)} ${round(cy + y * ry)}`;
  return `M${at(0, -1)}C${at(K, -1)} ${at(1, -K)} ${at(1, 0)}C${at(1, K)} ${at(K, 1)} ${at(0, 1)}C${at(-K, 1)} ${at(-1, K)} ${at(-1, 0)}C${at(-1, -K)} ${at(-K, -1)} ${at(0, -1)}Z`;
};

/** A four-pointed sparkle centered at (cx, cy), drawn with only M/C/Z so `place` can transform it. */
const star = (cx: number, cy: number, r: number): string => {
  const s = r * 0.16;
  const pt = (x: number, y: number) => `${round(cx + x)} ${round(cy + y)}`;
  return (
    `M${pt(0, -r)}` +
    `C${pt(s, -s)} ${pt(s, -s)} ${pt(r, 0)}` +
    `C${pt(s, s)} ${pt(s, s)} ${pt(0, r)}` +
    `C${pt(-s, s)} ${pt(-s, s)} ${pt(-r, 0)}` +
    `C${pt(-s, -s)} ${pt(-s, -s)} ${pt(0, -r)}Z`
  );
};

const repeat = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
/** A point on a circle, clockwise from the top. */
const around = (n: number, r: number, i: number, offset = 0): [number, number] => {
  const a = ((i * 360) / n + offset) * (Math.PI / 180);
  return [round(r * Math.sin(a)), round(-r * Math.cos(a))];
};

const YELLOW = '#E8C65A';
/** The flower's own three colors, by index, or a fixed one. Drawn in order. */
type Part = readonly [color: 0 | 1 | 2 | string, d: string];

const petal = (d: string, degrees: number) => place(turn(degrees), d);
const DAISY_SHADE = [0, 0, 1, 2, 2, 2, 1, 0] as const;
const LUPIN = repeat(16, (i) => ({ row: i >> 1, side: i % 2 ? 1 : -1 })).map(({ row, side }) => {
  const [x, y] = [side * (11 - row * 1.15), 10 - row * 11];
  return { color: (row + (side > 0 ? 1 : 0)) % 3, d: place(chain(move(x, y), turn(-side * 28)), oval(0, 0, 9 - row * 0.75, 7.5 - row * 0.55)) };
});
const ALLIUM = [[0, 0] as [number, number], ...repeat(6, (i) => around(6, 11, i, 90)), ...repeat(12, (i) => around(12, 22, i, 105))];
const three = (parts: readonly { color: number; d: string }[]): Part[] => ([2, 1, 0] as const).map((c) => [c, parts.filter((p) => p.color === c).map((p) => p.d).join('')]);

/** Each open flower, centered on the end of its stem. */
const HEADS: Record<Shape, { size: number; parts: readonly Part[] }> = {
  daisy: { size: 0.8, parts: [...three(DAISY_SHADE.map((color, i) => ({ color, d: petal(oval(0, -24, 12, 22), i * 45) }))), [YELLOW, oval(0, 0, 12)]] },
  tulip: {
    size: 1,
    parts: [
      [0, 'M-22 -44C-30 -10 -18 8 0 8C18 8 30 -10 22 -44L10 -28L0 -50L-10 -28Z'],
      [1, 'M0 -50L10 -28L22 -44C30 -10 18 8 0 8Z'],
      [2, 'M0 -44C-9 -26 -8 -2 0 8C8 -2 9 -26 0 -44Z'],
    ],
  },
  lupin: { size: 0.86, parts: [...three(LUPIN), [0, oval(0, -78, 4.5, 7)]] },
  poppy: {
    size: 0.98,
    parts: [
      ...([1, 0] as const).map((c): Part => [c, repeat(5, (i) => i).filter((i) => i % 2 === c).map((i) => oval(...around(5, 17, i), 17.5)).join('')]),
      [2, oval(0, 0, 15)],
      ['#33231F', oval(0, 0, 8.5)],
      [YELLOW, oval(0, 0, 3)],
    ],
  },
  allium: { size: 1, parts: [[2, oval(0, 0, 24)], ...three(ALLIUM.map(([x, y], i) => ({ color: (i * 2) % 3, d: oval(x, y, 6.4) })))] },
  wild: { size: 0.86, parts: [[2, repeat(5, (i) => petal(oval(0, -15, 10.5, 15), i * 72)).join('')], [0, repeat(5, (i) => petal(oval(0, -16, 8, 13), i * 72)).join('')], [YELLOW, oval(0, 0, 7)]] },
};

const BUD_TIP = 'M-9 -4C-9 -20 -4 -28 0 -33C4 -28 9 -20 9 -4Z';
const BUD_CUP = 'M-11 2C-13 -10 -7 -17 -4 -20L0 -8L4 -20C7 -17 13 -10 11 2C6 7 -6 7 -11 2Z';
const LEAF = 'M0 0C26 -4 46 -20 52 -44C24 -42 4 -26 0 0Z';
const LEAF_UNDER = 'M0 0C16 -14 34 -28 52 -44C46 -20 26 -4 0 0Z';
const MULCH = 'M-46 3C-40 -13 -20 -17 0 -17C20 -17 40 -13 46 3Z';
const MULCH_CHIPS = 'M-32 -3L-22 -7M-16 -9L-5 -6M2 -4L13 -8M16 -10L25 -6M27 -2L35 -4M-8 -1L0 0';

/** Each stem: how far it leans, how tall it is, and the size of its flower. */
const STEMS: Record<Stage, readonly (readonly [lean: number, height: number, size: number])[]> = {
  1: [],
  2: [[3, 78, 0.8]],
  3: [[4, 122, 1], [-32, 84, 0.74]],
  4: [[5, 150, 1.08], [-38, 112, 0.84], [37, 92, 0.74]],
};

const CROWN_Y: Record<Stage, number> = { 1: -56, 2: -104, 3: -146, 4: -172 };

export function drawPlant(plant: PlantVisual, colors: PlantColors, at: { x: number; y: number; scale: number }): Layer[] {
  const { flower, stage, season } = plant;
  const resting = season === 'rest';
  const base = chain(move(at.x, at.y), scale(at.scale));
  const c = resting ? { stem: colors.restStem, leaf: colors.restLeaf, under: colors.restLeafUnder } : { stem: colors.stem, leaf: colors.leaf, under: colors.leafUnder };
  // Resting leaves fold up, so it doesn't rest on color alone.
  const fold = resting ? chain(turn(-34), scale(1, 0.62)) : scale(1);
  const leafAt = (y: number, size: number, left: boolean) => chain(base, move(0, y), scale(left ? -size : size, size), fold);

  const stems = STEMS[stage];
  const leaves = stage === 1 ? [leafAt(-24, 0.55, false), leafAt(-24, 0.55, true)] : repeat(stage - 1, (i) => [leafAt(-6 - i * 24, 0.95 - i * 0.14, i % 2 === 1), leafAt(-2 - i * 22, 0.9 - i * 0.14, i % 2 === 0)]).flat();
  const stalks = stage === 1 ? 'M0 0C-1 -12 1 -20 0 -28' : stems.map(([x, h]) => `M0 0C${round(x * 0.1)} ${round(-h * 0.4)} ${round(x * 1.05)} ${round(-h * 0.55)} ${x} ${-h}`).join('');
  const layers: Layer[] = [
    { d: place(base, stalks), stroke: c.stem, width: 5.5 * at.scale },
    { d: leaves.map((m) => place(m, LEAF)).join(''), fill: c.leaf },
    { d: leaves.map((m) => place(m, LEAF_UNDER)).join(''), fill: c.under },
  ];
  for (const [x, h, size] of stems) {
    const lean = chain(base, move(x, -h), turn(x * 0.5));
    if (season === 'bloom') layers.push(...drawHead(flower, chain(lean, scale(size * HEADS[flower.shape].size))));
    else {
      const bud = chain(lean, scale(size * 0.92));
      layers.push({ d: place(bud, BUD_TIP), fill: resting ? colors.restBud : flower.colors[1] }, { d: place(bud, BUD_CUP), fill: c.leaf });
    }
  }
  if (plant.mulched) layers.push({ d: place(base, MULCH), fill: colors.mulch }, { d: place(base, MULCH_CHIPS), stroke: colors.mulchDark, width: 3.5 * at.scale });
  if (plant.birthday) {
    const cy = CROWN_Y[stage];
    layers.push(
      {
        d: place(
          base,
          star(-42, cy, 11) +
            star(40, cy + 14, 7.5) +
            star(-24, cy - 20, 5) +
            oval(24, cy - 16, 2.6) +
            oval(-52, cy + 16, 2.2),
        ),
        fill: colors.birthday,
      },
      {
        d: place(base, star(-42, cy, 5.2) + star(40, cy + 14, 3.6)),
        fill: colors.birthdayLight,
      },
    );
  }
  return layers;
}

function drawHead(flower: Flower, m: Matrix): Layer[] {
  return HEADS[flower.shape].parts.map(([color, d]) => ({ d: place(m, d), fill: typeof color === 'number' ? flower.colors[color] : color }));
}

/** One open flower on its own, for a label. */
export const drawFlower = (flower: Flower, at: { x: number; y: number; scale: number }): Layer[] => drawHead(flower, chain(move(at.x, at.y), scale(at.scale)));

/** Stands beside someone who could use a hello. */
export function drawBird(at: { x: number; y: number; scale: number }): Layer[] {
  const m = chain(move(at.x, at.y), scale(-at.scale, at.scale));
  return [
    { d: place(m, 'M-6 0L-6 9M4 0L4 9'), stroke: '#C99A35', width: 2.5 * at.scale },
    { d: place(m, 'M-22 -9L-40 -2L-20 1Z'), fill: '#7A5A48' },
    { d: place(m, 'M-24 -6C-24 -24 -8 -28 2 -30C12 -38 26 -30 24 -18C22 -4 12 3 -2 3C-14 3 -24 2 -24 -6Z'), fill: '#96705A' },
    { d: place(m, 'M24 -20C24 -6 14 3 0 3C-2 -8 8 -20 24 -20Z'), fill: '#E0705C' },
    { d: place(m, 'M-20 -9C-14 -20 -2 -19 2 -14C-2 -4 -12 -2 -20 -9Z'), fill: '#7A5A48' },
    { d: place(m, 'M23 -24L33 -20L23 -17Z'), fill: YELLOW },
    { d: place(m, oval(16, -25, 2.6)), fill: '#1D1C19' },
  ];
}
