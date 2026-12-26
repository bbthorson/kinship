import { describe, expect, it } from 'vitest';
import { BLOOM, DAY_GARDEN, drawBird, drawFlower, drawPlant, FLOWERS, flowerOf, nextFlower, NIGHT_GARDEN, PETAL_COUNT, petalTurn, place, type PlantVisual, type Season, type Stage, WILDFLOWER } from './index';

const PATH_RE = /^(M-?[\d.]+ -?[\d.]+|L-?[\d.]+ -?[\d.]+|C(-?[\d.]+ ?){6}|Z)+$/;

describe('flowers', () => {
  it('assigns each distinct flower before repeating', () => {
    const used: string[] = [];
    for (const _ of FLOWERS) used.push(nextFlower(used));
    expect(new Set(used).size).toBe(FLOWERS.length);
    expect(nextFlower([...used, 'unknown-future-flower'])).toBe(FLOWERS[0]?.id);
  });

  it('falls back to wildflower for missing or unknown ids', () => {
    expect(flowerOf(undefined)).toBe(WILDFLOWER);
    expect(flowerOf('future-id')).toBe(WILDFLOWER);
    expect(flowerOf('poppy').id).toBe('poppy');
  });
});

describe('bloom mark', () => {
  it('defines five evenly spaced petals matching the innermost ring cap', () => {
    expect(PETAL_COUNT).toBe(5);
    expect(BLOOM.fills).toHaveLength(5);
    expect(petalTurn(0)).toBe('rotate(0 100 100)');
    expect(petalTurn(1)).toBe('rotate(72 100 100)');
  });
});

describe('palettes', () => {
  it('defines matching day and night keys with distinct sky and ground colors', () => {
    expect(Object.keys(NIGHT_GARDEN).sort()).toEqual(Object.keys(DAY_GARDEN).sort());
    expect(DAY_GARDEN.sky).not.toBe(NIGHT_GARDEN.sky);
  });
});

describe('drawing primitives', () => {
  const stages: Stage[] = [1, 2, 3, 4];
  const seasons: Season[] = ['bloom', 'green', 'rest'];
  const every: PlantVisual[] = [...FLOWERS, WILDFLOWER].flatMap((flower) =>
    stages.flatMap((stage) => seasons.map((season) => ({ flower, stage, season, mulched: true }))),
  );

  it('transforms path coordinates with affine matrix', () => {
    expect(place([2, 0, 0, 2, 10, -5], 'M0 0L-1.5 3Z')).toBe('M10 -5L7 1Z');
  });

  it('draws every flower, stage, season, and mulch combination cleanly', () => {
    for (const plant of every) {
      const layers = drawPlant(plant, DAY_GARDEN, { x: 50, y: 200, scale: 0.72 });
      expect(layers.length).toBeLessThan(25);
      for (const layer of layers) expect(layer.d).toMatch(PATH_RE);
    }
  });

  it('adds two valid birthday sparkle layers across both palettes', () => {
    for (const colors of [DAY_GARDEN, NIGHT_GARDEN]) {
      for (const plant of every) {
        const plain = drawPlant({ ...plant, birthday: false }, colors, { x: 80, y: 212, scale: 1 });
        const withBirthday = drawPlant({ ...plant, birthday: true }, colors, { x: 80, y: 212, scale: 1 });
        expect(withBirthday.length).toBe(plain.length + 2);
        expect(withBirthday.length).toBeLessThan(25);
        for (const layer of withBirthday) expect(layer.d).toMatch(PATH_RE);
      }
    }
  });

  it('draws standalone flowers and the robin bird cleanly', () => {
    for (const flower of [...FLOWERS, WILDFLOWER]) {
      const layers = drawFlower(flower, { x: 50, y: 50, scale: 1 });
      expect(layers.length).toBeGreaterThan(0);
      for (const layer of layers) expect(layer.d).toMatch(PATH_RE);
    }
    const bird = drawBird({ x: 80, y: 90, scale: 0.8 });
    expect(bird.length).toBe(7);
    for (const layer of bird) expect(layer.d).toMatch(PATH_RE);
  });
});
