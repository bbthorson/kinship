import { useColorScheme } from 'react-native';

const light = { background: '#FBFAF7', surface: '#EFEDE6', text: '#1D1C19', muted: '#66635B', accent: '#2F6B4F', onAccent: '#FFFFFF', line: '#E0DDD3' };
const dark: typeof light = { background: '#151613', surface: '#23251F', text: '#EDEBE4', muted: '#A5A296', accent: '#8CCBA9', onAccent: '#10261B', line: '#30322B' };

export type Theme = typeof light;
export const useTheme = (): Theme => (useColorScheme() === 'dark' ? dark : light);
