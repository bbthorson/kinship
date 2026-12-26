/**
 * Zero-dependency SVG renderer ported from apps/mobile/src/garden/draw.ts,
 * apps/mobile/src/garden/flowers.ts, apps/mobile/src/ui/bloom-shape.ts, and
 * apps/mobile/src/ui/theme.ts (day palette) so the landing page displays
 * Kinship's exact botanical artwork.
 */

export type Shape = 'daisy' | 'tulip' | 'lupin' | 'poppy' | 'allium' | 'wild';
export type Stage = 1 | 2 | 3 | 4;
export type Season = 'bloom' | 'green' | 'rest';

export interface Flower {
  id: string;
  name: string;
  shape: Shape;
  colors: readonly [string, string, string];
}

export interface Plant {
  flower: Flower;
  stage: Stage;
  season: Season;
  mulched?: boolean;
}

interface Layer {
  d: string;
  fill?: string;
  stroke?: string;
  width?: number;
}

interface PlantColors {
  sky: string;
  far: string;
  near: string;
  ground: string;
  orb: string;
  stem: string;
  leaf: string;
  leafUnder: string;
  restStem: string;
  restLeaf: string;
  restLeafUnder: string;
  restBud: string;
  mulch: string;
  mulchDark: string;
}

export const DAY_GARDEN: PlantColors = {
  sky: '#E6F0E6',
  far: '#CFE4D1',
  near: '#B2D4BB',
  ground: '#93C3A3',
  orb: '#F3D27A',
  stem: '#2F6B4F',
  leaf: '#2F7A58',
  leafUnder: '#245740',
  restStem: '#5B7568',
  restLeaf: '#728C7F',
  restLeafUnder: '#546D61',
  restBud: '#E4E8D8',
  mulch: '#9A7852',
  mulchDark: '#79593B',
};

export const BLOOM = {
  box: 200,
  petal: { cx: 100, cy: 54, rx: 27, ry: 42 },
  center: 21,
  fills: ['#F6D3C4', '#EDB7A6', '#E49F8E', '#DB8C7C', '#D07E70'],
  heart: '#E8C65A',
} as const;

export const FLOWERS: Record<string, Flower> = {
  poppy: { id: 'poppy', name: 'Red poppy', shape: 'poppy', colors: ['#F0907A', '#E0705C', '#C95848'] },
  tulip: { id: 'tulip', name: 'Yellow tulip', shape: 'tulip', colors: ['#F3D27A', '#E3B84F', '#C99A35'] },
  allium: { id: 'allium', name: 'Blue allium', shape: 'allium', colors: ['#B5D6E8', '#8CBCD6', '#6BA0C0'] },
  daisy: { id: 'daisy', name: 'Pink daisy', shape: 'daisy', colors: ['#F6D3C4', '#EDB7A6', '#DB8C7C'] },
  lupin: { id: 'lupin', name: 'Purple lupin', shape: 'lupin', colors: ['#CDB9E8', '#B39ADA', '#977BC4'] },
  wild: { id: 'wild', name: 'Wildflower', shape: 'wild', colors: ['#FBF6E6', '#EFE6CC', '#D9CCA6'] },
};

const getFlower = (id: string): Flower => FLOWERS[id] ?? FLOWERS.wild!;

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
const place = (m: Matrix, d: string): string =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => `${round(m[0] * +x + m[2] * +y + m[4])} ${round(m[1] * +x + m[3] * +y + m[5])}`);

const K = 0.5523;
const oval = (cx: number, cy: number, rx: number, ry = rx): string => {
  const at = (x: number, y: number) => `${round(cx + x * rx)} ${round(cy + y * ry)}`;
  return `M${at(0, -1)}C${at(K, -1)} ${at(1, -K)} ${at(1, 0)}C${at(1, K)} ${at(K, 1)} ${at(0, 1)}C${at(-K, 1)} ${at(-1, K)} ${at(-1, 0)}C${at(-1, -K)} ${at(-K, -1)} ${at(0, -1)}Z`;
};

const repeat = <T>(n: number, make: (i: number) => T): T[] => Array.from({ length: n }, (_, i) => make(i));
const around = (n: number, r: number, i: number, offset = 0): [number, number] => {
  const a = ((i * 360) / n + offset) * (Math.PI / 180);
  return [round(r * Math.sin(a)), round(-r * Math.cos(a))];
};

const YELLOW = '#E8C65A';
type Part = readonly [color: 0 | 1 | 2 | string, d: string];

const petal = (d: string, degrees: number) => place(turn(degrees), d);
const DAISY_SHADE = [0, 0, 1, 2, 2, 2, 1, 0] as const;
const LUPIN = repeat(16, (i) => ({ row: i >> 1, side: i % 2 ? 1 : -1 })).map(({ row, side }) => {
  const [x, y] = [side * (11 - row * 1.15), 10 - row * 11];
  return { color: (row + (side > 0 ? 1 : 0)) % 3, d: place(chain(move(x, y), turn(-side * 28)), oval(0, 0, 9 - row * 0.75, 7.5 - row * 0.55)) };
});
const ALLIUM: readonly [number, number][] = [[0, 0], ...repeat(6, (i) => around(6, 11, i, 90)), ...repeat(12, (i) => around(12, 22, i, 105))];
const three = (parts: readonly { color: number; d: string }[]): Part[] => ([2, 1, 0] as const).map((c) => [c, parts.filter((p) => p.color === c).map((p) => p.d).join('')]);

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

const STEMS: Record<Stage, readonly (readonly [lean: number, height: number, size: number])[]> = {
  1: [],
  2: [[3, 78, 0.8]],
  3: [[4, 122, 1], [-32, 84, 0.74]],
  4: [[5, 150, 1.08], [-38, 112, 0.84], [37, 92, 0.74]],
};

function drawHead(flower: Flower, m: Matrix): Layer[] {
  return HEADS[flower.shape].parts.map(([color, d]) => ({
    d: place(m, d),
    fill: typeof color === 'number' ? flower.colors[color] : color,
  }));
}

function drawPlant(plant: Plant, colors: PlantColors, at: { x: number; y: number; scale: number }): Layer[] {
  const { flower, stage, season } = plant;
  const resting = season === 'rest';
  const base = chain(move(at.x, at.y), scale(at.scale));
  const c = resting
    ? { stem: colors.restStem, leaf: colors.restLeaf, under: colors.restLeafUnder }
    : { stem: colors.stem, leaf: colors.leaf, under: colors.leafUnder };
  const fold = resting ? chain(turn(-34), scale(1, 0.62)) : scale(1);
  const leafAt = (y: number, size: number, left: boolean) => chain(base, move(0, y), scale(left ? -size : size, size), fold);

  const stems = STEMS[stage];
  const leaves =
    stage === 1
      ? [leafAt(-24, 0.55, false), leafAt(-24, 0.55, true)]
      : repeat(stage - 1, (i) => [leafAt(-6 - i * 24, 0.95 - i * 0.14, i % 2 === 1), leafAt(-2 - i * 22, 0.9 - i * 0.14, i % 2 === 0)]).flat();
  const stalks =
    stage === 1
      ? 'M0 0C-1 -12 1 -20 0 -28'
      : stems.map(([x, h]) => `M0 0C${round(x * 0.1)} ${round(-h * 0.4)} ${round(x * 1.05)} ${round(-h * 0.55)} ${x} ${-h}`).join('');
  const layers: Layer[] = [
    { d: place(base, stalks), stroke: c.stem, width: round(5.5 * at.scale) },
    { d: leaves.map((m) => place(m, LEAF)).join(''), fill: c.leaf },
    { d: leaves.map((m) => place(m, LEAF_UNDER)).join(''), fill: c.under },
  ];
  for (const [x, h, size] of stems) {
    const lean = chain(base, move(x, -h), turn(x * 0.5));
    if (season === 'bloom') {
      layers.push(...drawHead(flower, chain(lean, scale(size * HEADS[flower.shape].size))));
    } else {
      const bud = chain(lean, scale(size * 0.92));
      layers.push({ d: place(bud, BUD_TIP), fill: resting ? colors.restBud : flower.colors[1] }, { d: place(bud, BUD_CUP), fill: c.leaf });
    }
  }
  if (plant.mulched) {
    layers.push({ d: place(base, MULCH), fill: colors.mulch }, { d: place(base, MULCH_CHIPS), stroke: colors.mulchDark, width: round(3.5 * at.scale) });
  }
  return layers;
}

function drawBird(at: { x: number; y: number; scale: number }): Layer[] {
  const m = chain(move(at.x, at.y), scale(-at.scale, at.scale));
  return [
    { d: place(m, 'M-6 0L-6 9M4 0L4 9'), stroke: '#C99A35', width: round(2.5 * at.scale) },
    { d: place(m, 'M-22 -9L-40 -2L-20 1Z'), fill: '#7A5A48' },
    { d: place(m, 'M-24 -6C-24 -24 -8 -28 2 -30C12 -38 26 -30 24 -18C22 -4 12 3 -2 3C-14 3 -24 2 -24 -6Z'), fill: '#96705A' },
    { d: place(m, 'M24 -20C24 -6 14 3 0 3C-2 -8 8 -20 24 -20Z'), fill: '#E0705C' },
    { d: place(m, 'M-20 -9C-14 -20 -2 -19 2 -14C-2 -4 -12 -2 -20 -9Z'), fill: '#7A5A48' },
    { d: place(m, 'M23 -24L33 -20L23 -17Z'), fill: YELLOW },
    { d: place(m, oval(16, -25, 2.6)), fill: '#1D1C19' },
  ];
}

function renderLayers(layers: readonly Layer[]): string {
  return layers
    .map(({ d, fill, stroke, width }) => {
      const attrs = [`d="${d}"`, `fill="${fill ?? 'none'}"`];
      if (stroke) attrs.push(`stroke="${stroke}"`);
      if (width !== undefined) attrs.push(`stroke-width="${width}"`);
      attrs.push('stroke-linecap="round"');
      return `<path ${attrs.join(' ')}/>`;
    })
    .join('');
}

function shadowEllipse(x: number, y: number, rx = 30): string {
  return `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="5" fill="#10261B" opacity="0.11"/>`;
}

function pin(id: 'a' | 'b' | 'c' | 'd', cx: number, cy: number): string {
  return `<g class="plate-pin" data-pin="${id}" transform="translate(${cx} ${cy})"><circle r="13" fill="#B94A3B"/><circle r="15" fill="none" stroke="#FBFAF7" stroke-width="2"/><text x="0" y="5" text-anchor="middle" fill="#FFFFFF" font-family="Literata, Georgia, serif" font-style="italic" font-size="14" font-weight="600">${id}</text></g>`;
}

/** Five-petal Kinship mark matching apps/mobile/assets/splash.svg. */
export function renderMarkSvg(size = 28): string {
  const petals = BLOOM.fills
    .map((fill, i) => `<ellipse cx="${BLOOM.petal.cx}" cy="${BLOOM.petal.cy}" rx="${BLOOM.petal.rx}" ry="${BLOOM.petal.ry}" fill="${fill}" transform="rotate(${(i * 360) / BLOOM.fills.length} 100 100)"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${BLOOM.box} ${BLOOM.box}" aria-hidden="true">${petals}<circle cx="100" cy="100" r="${BLOOM.center}" fill="${BLOOM.heart}"/></svg>`;
}

/** Standalone SVG document served at /favicon.svg. */
export function renderFaviconSvg(): string {
  const petals = BLOOM.fills
    .map((fill, i) => `<ellipse cx="${BLOOM.petal.cx}" cy="${BLOOM.petal.cy}" rx="${BLOOM.petal.rx}" ry="${BLOOM.petal.ry}" fill="${fill}" transform="rotate(${(i * 360) / BLOOM.fills.length} 100 100)"/>`)
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BLOOM.box} ${BLOOM.box}">${petals}<circle cx="100" cy="100" r="${BLOOM.center}" fill="${BLOOM.heart}"/></svg>`;
}

/**
 * Plate 1: editorial field plate explaining the four visual rules of the garden.
 * All meaning is also stated in the HTML legend immediately below the plate.
 */
export function renderPlateOneSvg(): string {
  const g = DAY_GARDEN;

  // Background horizon specimens (soft context showing closeness layers).
  const farPlants = [
    { x: 64, y: 170, scale: 0.28, plant: { flower: getFlower('daisy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 138, y: 158, scale: 0.25, plant: { flower: getFlower('wild'), stage: 2 as Stage, season: 'green' as Season } },
    { x: 212, y: 164, scale: 0.27, plant: { flower: getFlower('allium'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 392, y: 158, scale: 0.26, plant: { flower: getFlower('poppy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 468, y: 168, scale: 0.28, plant: { flower: getFlower('lupin'), stage: 2 as Stage, season: 'rest' as Season } },
    { x: 560, y: 164, scale: 0.25, plant: { flower: getFlower('tulip'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 648, y: 172, scale: 0.27, plant: { flower: getFlower('daisy'), stage: 3 as Stage, season: 'bloom' as Season } },
  ];

  const midPlants = [
    { x: 48, y: 244, scale: 0.44, plant: { flower: getFlower('lupin'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 224, y: 242, scale: 0.44, plant: { flower: getFlower('wild'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 416, y: 236, scale: 0.44, plant: { flower: getFlower('tulip'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 668, y: 236, scale: 0.43, plant: { flower: getFlower('allium'), stage: 3 as Stage, season: 'bloom' as Season } },
  ];

  // Foreground specimen groups keyed to callouts a, b, c, d.
  const poppyA1 = drawPlant({ flower: getFlower('poppy'), stage: 3, season: 'bloom' }, g, { x: 112, y: 350, scale: 0.88 });
  const poppyA2 = drawPlant({ flower: getFlower('poppy'), stage: 2, season: 'bloom' }, g, { x: 190, y: 364, scale: 0.8 });

  const alliumB = drawPlant({ flower: getFlower('allium'), stage: 4, season: 'bloom' }, g, { x: 342, y: 356, scale: 0.94 });

  const daisyBloomC = drawPlant({ flower: getFlower('daisy'), stage: 3, season: 'bloom' }, g, { x: 488, y: 348, scale: 0.86 });
  const daisyRestC = drawPlant({ flower: getFlower('daisy'), stage: 3, season: 'rest' }, g, { x: 576, y: 362, scale: 0.86 });
  const robin = drawBird({ x: 632, y: 354, scale: 0.82 });

  const closeD = drawPlant({ flower: getFlower('tulip'), stage: 2, season: 'bloom' }, g, { x: 706, y: 360, scale: 0.56 });

  const bgMarkup = [
    ...farPlants.map((p) => renderLayers(drawPlant(p.plant, g, p))),
    ...midPlants.map((p) => renderLayers(drawPlant(p.plant, g, p))),
  ].join('');

  return `<svg class="plate-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 760 400" aria-hidden="true">
    <defs>
      <clipPath id="plate-clip"><rect x="0" y="0" width="760" height="400" rx="14"/></clipPath>
    </defs>
    <g clip-path="url(#plate-clip)">
      <rect width="760" height="400" fill="${g.sky}"/>
      <circle cx="662" cy="72" r="36" fill="${g.orb}" opacity="0.55"/>
      <path d="M-4 146C140 112 290 130 430 142C560 152 670 124 764 138V410H-4Z" fill="${g.far}"/>
      <g class="plate-group" data-callout="d">
        <path d="M-4 226C135 204 285 212 428 224C565 236 675 210 764 218V410H-4Z" fill="${g.near}"/>
      </g>
      <g class="plate-bg">${bgMarkup}</g>
      <path d="M-4 320C150 300 315 312 468 310C600 308 690 300 764 314V410H-4Z" fill="${g.ground}"/>

      <g class="plate-group" data-callout="a">
        ${shadowEllipse(112, 350, 28)}
        ${shadowEllipse(190, 364, 24)}
        ${renderLayers(poppyA1)}
        ${renderLayers(poppyA2)}
        <path d="M150 184L118 232M150 184L188 286" stroke="#B94A3B" stroke-width="1.35" stroke-dasharray="3 3" opacity="0.85"/>
        ${pin('a', 150, 172)}
      </g>

      <g class="plate-group" data-callout="b">
        ${shadowEllipse(342, 356, 32)}
        ${renderLayers(alliumB)}
        <path d="M276 196V356M270 196H282M270 356H282" stroke="#10261B" stroke-width="1.4" opacity="0.65"/>
        <path d="M276 160V192" stroke="#B94A3B" stroke-width="1.35" stroke-dasharray="3 3" opacity="0.85"/>
        ${pin('b', 276, 146)}
      </g>

      <g class="plate-group" data-callout="c">
        ${shadowEllipse(488, 348, 28)}
        ${shadowEllipse(576, 362, 28)}
        ${renderLayers(daisyBloomC)}
        ${renderLayers(daisyRestC)}
        ${renderLayers(robin)}
        <path d="M540 184L494 234M540 184L578 250" stroke="#B94A3B" stroke-width="1.35" stroke-dasharray="3 3" opacity="0.85"/>
        ${pin('c', 540, 172)}
      </g>

      <g class="plate-group" data-callout="d">
        ${shadowEllipse(706, 360, 18)}
        ${renderLayers(closeD)}
        <path d="M726 170L734 170V360L726 360" fill="none" stroke="#10261B" stroke-width="1.3" opacity="0.5"/>
        <path d="M716 254L732 254" stroke="#B94A3B" stroke-width="1.35" stroke-dasharray="3 3" opacity="0.85"/>
        ${pin('d', 706, 254)}
      </g>
    </g>
  </svg>`;
}

/** Concentric circles visualizing the 5 / 15 / 50 rings beside the ring table. */
export function renderRingsSvg(): string {
  const g = DAY_GARDEN;
  const markPetals = BLOOM.fills
    .map((fill, i) => `<ellipse cx="100" cy="54" rx="27" ry="42" fill="${fill}" transform="rotate(${(i * 360) / BLOOM.fills.length} 100 100)"/>`)
    .join('');
  return `<svg class="rings-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280" aria-hidden="true">
    <circle cx="140" cy="140" r="130" fill="${g.sky}" stroke="#9BB9A4" stroke-width="1"/>
    <circle cx="140" cy="140" r="108" fill="${g.far}" stroke="#89AD94" stroke-width="1"/>
    <circle cx="140" cy="140" r="78" fill="${g.near}" stroke="#6E9A7D" stroke-width="1"/>
    <circle cx="140" cy="140" r="48" fill="${g.ground}" stroke="#2F6B4F" stroke-width="1.25"/>
    <g transform="translate(120 124) scale(0.20)">
      ${markPetals}
      <circle cx="100" cy="100" r="${BLOOM.center}" fill="${BLOOM.heart}"/>
    </g>
    <text x="140" y="54" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="600">50</text>
    <text x="140" y="83" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="600">15</text>
    <text x="140" y="114" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="700">5</text>
  </svg>`;
}

/** One stage-4 Red poppy specimen for the bloom / green / rest triptych. */
export function renderSeasonSpecimenSvg(season: Season): string {
  const g = DAY_GARDEN;
  const layers = drawPlant({ flower: getFlower('poppy'), stage: 4, season }, g, { x: 92, y: 212, scale: 0.94 });
  return `<svg class="specimen-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 184 228" aria-hidden="true">
    <ellipse cx="92" cy="212" rx="34" ry="5.5" fill="#10261B" opacity="0.11"/>
    ${renderLayers(layers)}
  </svg>`;
}
