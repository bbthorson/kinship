import { DAY_GARDEN, NIGHT_GARDEN } from '@kinship/garden';
import { useColorScheme } from 'react-native';

/** The flower card and highlighted dates keep the same colors day and night. */
const always = { card: '#8CCBA9', onCard: '#10261B', cardStrong: '#15392A', onCardStrong: '#F1EFE8', petal: '#EDB7A6', onPetal: '#3A1710', star: '#E8C65A' };
const light = { ...always, background: '#FBFAF7', surface: '#EFEDE6', text: '#1D1C19', muted: '#66635B', accent: '#2F6B4F', onAccent: '#FFFFFF', line: '#E0DDD3', star: '#8A6A10', garden: DAY_GARDEN };
const dark: typeof light = { ...always, background: '#151613', surface: '#23251F', text: '#F1EFE8', muted: '#B3B0A4', accent: '#8CCBA9', onAccent: '#10261B', line: '#34372E', garden: NIGHT_GARDEN };

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
