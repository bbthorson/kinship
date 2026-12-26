import { BLOOM, DAY_GARDEN, drawBird, drawPlant, flowerOf, type Layer, petalTurn, type Season, type Stage } from '@kinship/garden';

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

function markInnerSvg(): string {
  const petals = BLOOM.fills
    .map((fill, i) => `<ellipse cx="${BLOOM.petal.cx}" cy="${BLOOM.petal.cy}" rx="${BLOOM.petal.rx}" ry="${BLOOM.petal.ry}" fill="${fill}" transform="${petalTurn(i)}"/>`)
    .join('');
  return `${petals}<circle cx="100" cy="100" r="${BLOOM.center}" fill="${BLOOM.heart}"/>`;
}

/** Five-petal Kinship mark matching apps/mobile/assets/splash.svg. */
export function renderMarkSvg(size = 28): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${BLOOM.box} ${BLOOM.box}" aria-hidden="true">${markInnerSvg()}</svg>`;
}

/** Standalone SVG document served at /favicon.svg. */
export function renderFaviconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BLOOM.box} ${BLOOM.box}">${markInnerSvg()}</svg>`;
}

/**
 * Plate 1: editorial field plate explaining the four visual rules of the garden.
 * All meaning is also stated in the HTML legend immediately below the plate.
 */
export function renderPlateOneSvg(): string {
  const g = DAY_GARDEN;

  const farPlants = [
    { x: 64, y: 170, scale: 0.28, plant: { flower: flowerOf('daisy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 138, y: 158, scale: 0.25, plant: { flower: flowerOf('wild'), stage: 2 as Stage, season: 'green' as Season } },
    { x: 212, y: 164, scale: 0.27, plant: { flower: flowerOf('allium'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 392, y: 158, scale: 0.26, plant: { flower: flowerOf('poppy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 468, y: 168, scale: 0.28, plant: { flower: flowerOf('lupin'), stage: 2 as Stage, season: 'rest' as Season } },
    { x: 560, y: 164, scale: 0.25, plant: { flower: flowerOf('tulip'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 648, y: 172, scale: 0.27, plant: { flower: flowerOf('daisy'), stage: 3 as Stage, season: 'bloom' as Season } },
  ];

  const midPlants = [
    { x: 48, y: 244, scale: 0.44, plant: { flower: flowerOf('lupin'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 224, y: 242, scale: 0.44, plant: { flower: flowerOf('wild'), stage: 3 as Stage, season: 'green' as Season } },
    { x: 416, y: 236, scale: 0.44, plant: { flower: flowerOf('tulip'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 668, y: 236, scale: 0.43, plant: { flower: flowerOf('allium'), stage: 3 as Stage, season: 'bloom' as Season } },
  ];

  const poppyA1 = drawPlant({ flower: flowerOf('poppy'), stage: 3, season: 'bloom' }, g, { x: 112, y: 350, scale: 0.88 });
  const poppyA2 = drawPlant({ flower: flowerOf('poppy'), stage: 2, season: 'bloom' }, g, { x: 190, y: 364, scale: 0.8 });
  const alliumB = drawPlant({ flower: flowerOf('allium'), stage: 4, season: 'bloom' }, g, { x: 342, y: 356, scale: 0.94 });
  const daisyBloomC = drawPlant({ flower: flowerOf('daisy'), stage: 3, season: 'bloom' }, g, { x: 488, y: 348, scale: 0.86 });
  const daisyRestC = drawPlant({ flower: flowerOf('daisy'), stage: 3, season: 'rest' }, g, { x: 576, y: 362, scale: 0.86 });
  const robin = drawBird({ x: 632, y: 354, scale: 0.82 });
  const closeD = drawPlant({ flower: flowerOf('tulip'), stage: 2, season: 'bloom' }, g, { x: 706, y: 360, scale: 0.56 });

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
  return `<svg class="rings-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 280" aria-hidden="true">
    <circle cx="140" cy="140" r="130" fill="${g.sky}" stroke="#9BB9A4" stroke-width="1"/>
    <circle cx="140" cy="140" r="108" fill="${g.far}" stroke="#89AD94" stroke-width="1"/>
    <circle cx="140" cy="140" r="78" fill="${g.near}" stroke="#6E9A7D" stroke-width="1"/>
    <circle cx="140" cy="140" r="48" fill="${g.ground}" stroke="#2F6B4F" stroke-width="1.25"/>
    <g transform="translate(120 124) scale(0.20)">
      ${markInnerSvg()}
    </g>
    <text x="140" y="54" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="600">50</text>
    <text x="140" y="83" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="600">15</text>
    <text x="140" y="114" text-anchor="middle" fill="#10261B" font-family="Figtree, system-ui, sans-serif" font-size="13" font-weight="700">5</text>
  </svg>`;
}

/** One stage-4 Red poppy specimen for the bloom / green / rest triptych. */
export function renderSeasonSpecimenSvg(season: Season): string {
  const g = DAY_GARDEN;
  const layers = drawPlant({ flower: flowerOf('poppy'), stage: 4, season }, g, { x: 92, y: 212, scale: 0.94 });
  return `<svg class="specimen-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 184 228" aria-hidden="true">
    <ellipse cx="92" cy="212" rx="34" ry="5.5" fill="#10261B" opacity="0.11"/>
    ${renderLayers(layers)}
  </svg>`;
}

/** Clean botanical garden banner used by the OG image generator. */
export function renderOgGardenSvg(): string {
  const g = DAY_GARDEN;
  const specs = [
    { x: 90, y: 550, scale: 0.72, plant: { flower: flowerOf('lupin'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 205, y: 562, scale: 0.88, plant: { flower: flowerOf('poppy'), stage: 4 as Stage, season: 'bloom' as Season } },
    { x: 325, y: 568, scale: 0.78, plant: { flower: flowerOf('allium'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 430, y: 562, scale: 0.72, plant: { flower: flowerOf('daisy'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 525, y: 566, scale: 0.68, plant: { flower: flowerOf('tulip'), stage: 2 as Stage, season: 'bloom' as Season } },
  ];
  const back = [
    { x: 40, y: 472, scale: 0.34, plant: { flower: flowerOf('daisy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 145, y: 460, scale: 0.32, plant: { flower: flowerOf('wild'), stage: 2 as Stage, season: 'green' as Season } },
    { x: 265, y: 468, scale: 0.36, plant: { flower: flowerOf('tulip'), stage: 3 as Stage, season: 'bloom' as Season } },
    { x: 390, y: 462, scale: 0.34, plant: { flower: flowerOf('poppy'), stage: 2 as Stage, season: 'bloom' as Season } },
    { x: 490, y: 466, scale: 0.34, plant: { flower: flowerOf('allium'), stage: 3 as Stage, season: 'green' as Season } },
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 580 630" width="580" height="630">
    <rect width="580" height="630" fill="${g.sky}"/>
    <circle cx="468" cy="112" r="56" fill="${g.orb}" opacity="0.62"/>
    <path d="M-4 396C120 356 260 374 390 388C480 398 540 374 584 382V634H-4Z" fill="${g.far}"/>
    <path d="M-4 456C135 430 270 440 410 452C490 460 545 438 584 446V634H-4Z" fill="${g.near}"/>
    ${back.map((p) => renderLayers(drawPlant(p.plant, g, p))).join('')}
    <path d="M-4 522C130 502 275 512 415 514C500 516 545 508 584 516V634H-4Z" fill="${g.ground}"/>
    ${specs.map((p) => shadowEllipse(p.x, p.y, 26 * p.scale) + renderLayers(drawPlant(p.plant, g, p))).join('')}
    ${renderLayers(drawBird({ x: 486, y: 556, scale: 0.85 }))}
  </svg>`;
}
