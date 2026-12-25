import { useColorScheme } from 'react-native';

/** The flower card and highlighted dates keep the same colors day and night. */
const always = { card: '#8CCBA9', onCard: '#10261B', cardStrong: '#15392A', onCardStrong: '#F1EFE8', petal: '#EDB7A6', onPetal: '#3A1710', star: '#E8C65A' };
const day = {
  sky: '#E6F0E6', far: '#CFE4D1', near: '#B2D4BB', ground: '#93C3A3', name: '#10261B', orb: '#F3D27A',
  stem: '#2F6B4F', leaf: '#2F7A58', leafUnder: '#245740', restStem: '#5B7568', restLeaf: '#728C7F', restLeafUnder: '#546D61', restBud: '#E4E8D8', mulch: '#9A7852', mulchDark: '#79593B',
};
const night: typeof day = {
  sky: '#1A2621', far: '#20352B', near: '#294536', ground: '#335643', name: '#F1EFE8', orb: '#EDE6C8',
  stem: '#4C9A75', leaf: '#5BAA84', leafUnder: '#3F8462', restStem: '#7E9A8C', restLeaf: '#8FAA9C', restLeafUnder: '#6F8C80', restBud: '#C9D2BE', mulch: '#8A6A4B', mulchDark: '#6E5238',
};
const light = { ...always, background: '#FBFAF7', surface: '#EFEDE6', text: '#1D1C19', muted: '#66635B', accent: '#2F6B4F', onAccent: '#FFFFFF', line: '#E0DDD3', star: '#8A6A10', garden: day };
const dark: typeof light = { ...always, background: '#151613', surface: '#23251F', text: '#F1EFE8', muted: '#B3B0A4', accent: '#8CCBA9', onAccent: '#10261B', line: '#34372E', garden: night };

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
