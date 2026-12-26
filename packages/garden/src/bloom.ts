/** The app's mark: one petal for each person in the innermost ring. `apps/mobile/assets/splash.svg` is the same drawing. */
export const BLOOM = {
  box: 200,
  petal: { cx: 100, cy: 54, rx: 27, ry: 42 },
  center: 21,
  fills: ['#F6D3C4', '#EDB7A6', '#E49F8E', '#DB8C7C', '#D07E70'],
  heart: '#E8C65A',
} as const;
export const PETAL_COUNT = BLOOM.fills.length;
export const petalTurn = (i: number): string => `rotate(${(i * 360) / PETAL_COUNT} 100 100)`;
