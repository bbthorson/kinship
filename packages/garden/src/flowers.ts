/**
 * The kinds of flower a label can have. A label's people all grow the same one
 * (decision 0010). An id is permanent once saved.
 */
export type Shape = 'daisy' | 'tulip' | 'lupin' | 'poppy' | 'allium' | 'wild';

export interface Flower {
  id: string;
  name: string;
  shape: Shape;
  /** Light to dark. The same day and night. */
  colors: readonly [string, string, string];
}

/** In the order new labels get them, so the first few look as different as possible. */
export const FLOWERS: readonly Flower[] = [
  { id: 'poppy', name: 'Red poppy', shape: 'poppy', colors: ['#F0907A', '#E0705C', '#C95848'] },
  { id: 'tulip', name: 'Yellow tulip', shape: 'tulip', colors: ['#F3D27A', '#E3B84F', '#C99A35'] },
  { id: 'allium', name: 'Blue allium', shape: 'allium', colors: ['#B5D6E8', '#8CBCD6', '#6BA0C0'] },
  { id: 'daisy', name: 'Pink daisy', shape: 'daisy', colors: ['#F6D3C4', '#EDB7A6', '#DB8C7C'] },
  { id: 'lupin', name: 'Purple lupin', shape: 'lupin', colors: ['#CDB9E8', '#B39ADA', '#977BC4'] },
  { id: 'tulip-red', name: 'Red tulip', shape: 'tulip', colors: ['#EE8FA0', '#D9667C', '#B84A62'] },
  { id: 'poppy-yellow', name: 'Orange poppy', shape: 'poppy', colors: ['#F8C471', '#EDA64A', '#D0862F'] },
  { id: 'daisy-blue', name: 'Blue daisy', shape: 'daisy', colors: ['#C9D3F2', '#A3B2E4', '#7D8FCB'] },
  { id: 'lupin-pink', name: 'Pink lupin', shape: 'lupin', colors: ['#F4C2D4', '#E79DB9', '#CF7A9C'] },
  { id: 'allium-purple', name: 'Purple allium', shape: 'allium', colors: ['#DDBBE6', '#C393D1', '#A271B3'] },
];

/** For someone whose friendship has no label yet. */
export const WILDFLOWER: Flower = { id: 'wild', name: 'Wildflower', shape: 'wild', colors: ['#FBF6E6', '#EFE6CC', '#D9CCA6'] };

const byId = new Map(FLOWERS.map((f) => [f.id, f]));

/** One this version doesn't know, from a newer one, grows as a wildflower until the app is updated. */
export const flowerOf = (id: string | undefined): Flower => (id === undefined ? undefined : byId.get(id)) ?? WILDFLOWER;

/** The first flower no label has yet, or the least used once they all do. */
export function nextFlower(used: readonly string[]): string {
  const count = (id: string) => used.filter((u) => u === id).length;
  return FLOWERS.reduce((best, f) => (count(f.id) < count(best.id) ? f : best), FLOWERS[0] ?? WILDFLOWER).id;
}
