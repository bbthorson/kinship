import { BLOOM, petalTurn } from '@kinship/garden';
import Svg, { Circle, Ellipse } from 'react-native-svg';
import { useTheme } from './theme';

/** The mark, with only the first `filled` petals colored in. Decoration: say the number in words beside it. */
export function Bloom({ size, filled = BLOOM.fills.length }: { size: number; filled?: number }) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${BLOOM.box} ${BLOOM.box}`} accessible={false}>
      {BLOOM.fills.map((fill, i) => (
        <Ellipse key={fill} {...BLOOM.petal} fill={i < filled ? fill : t.surface} stroke={i < filled ? 'none' : t.line} strokeWidth={2} transform={petalTurn(i)} />
      ))}
      <Circle cx={100} cy={100} r={BLOOM.center} fill={BLOOM.heart} />
    </Svg>
  );
}
