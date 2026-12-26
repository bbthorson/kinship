export interface PlantColors {
  stem: string;
  leaf: string;
  leafUnder: string;
  restStem: string;
  restLeaf: string;
  restLeafUnder: string;
  restBud: string;
  mulch: string;
  mulchDark: string;
  birthday: string;
  birthdayLight: string;
}

export interface GardenPalette extends PlantColors {
  sky: string;
  far: string;
  near: string;
  ground: string;
  name: string;
  orb: string;
}

export const DAY_GARDEN: GardenPalette = {
  sky: '#E6F0E6',
  far: '#CFE4D1',
  near: '#B2D4BB',
  ground: '#93C3A3',
  name: '#10261B',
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
  birthday: '#D4921A',
  birthdayLight: '#F7DF8C',
};

export const NIGHT_GARDEN: GardenPalette = {
  sky: '#1A2621',
  far: '#20352B',
  near: '#294536',
  ground: '#335643',
  name: '#F1EFE8',
  orb: '#EDE6C8',
  stem: '#4C9A75',
  leaf: '#5BAA84',
  leafUnder: '#3F8462',
  restStem: '#7E9A8C',
  restLeaf: '#8FAA9C',
  restLeafUnder: '#6F8C80',
  restBud: '#C9D2BE',
  mulch: '#8A6A4B',
  mulchDark: '#6E5238',
  birthday: '#F3D27A',
  birthdayLight: '#FFF2C2',
};
