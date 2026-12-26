import { drawFlower, drawPlant, type Flower, type Layer } from '@kinship/garden';
import { useMemo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { toPlantVisual, type Plant } from '../garden/plant';
import { useTheme } from './theme';

export function Layers({ layers }: { layers: readonly Layer[] }) {
  return layers.map(({ d, fill, stroke, width }, i) => <Path key={i} d={d} fill={fill ?? 'none'} stroke={stroke} strokeWidth={width} strokeLinecap="round" />);
}

/** One plant on its own. Decorative: say what it shows in words beside it. */
export function PlantPicture({ plant, height }: { plant: Plant; height: number }) {
  const { garden } = useTheme();
  const { flower, stage, season, mulched, birthday } = toPlantVisual(plant);
  const layers = useMemo(() => drawPlant({ flower, stage, season, mulched, birthday }, garden, { x: 80, y: 212, scale: 1 }), [flower, stage, season, mulched, birthday, garden]);
  return (
    <Svg width={(height * 160) / 220} height={height} viewBox="0 0 160 220" accessible={false}>
      <Layers layers={layers} />
    </Svg>
  );
}

export function FlowerPicture({ flower, size }: { flower: Flower; size: number }) {
  // Tulips and lupins stand up from the end of their stem, so they start lower.
  const tall = flower.shape === 'lupin' ? { x: 50, y: 78, scale: 0.92 } : flower.shape === 'tulip' ? { x: 50, y: 82, scale: 1.3 } : { x: 50, y: 50, scale: flower.shape === 'daisy' ? 1 : 1.25 };
  const layers = useMemo(() => drawFlower(flower, tall), [flower]);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible={false}>
      <Layers layers={layers} />
    </Svg>
  );
}
