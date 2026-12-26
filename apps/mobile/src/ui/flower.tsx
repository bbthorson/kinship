import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

const PETALS = ['#F6D3C4', '#EDB7A6', '#E49F8E', '#DB8C7C', '#D07E70', '#DB8C7C', '#EDB7A6', '#F6D3C4'];

/** Decoration for the featured card. The stem is long so it always reaches the card's edge. */
export function Flower() {
  return (
    <Svg width={210} height={420} viewBox="0 0 210 420" style={{ position: 'absolute', right: -28, top: -14 }} pointerEvents="none" accessible={false}>
      <Path d="M123 420C126 300 112 170 118 96" fill="none" stroke="#1E4A37" strokeWidth={7} />
      <Path d="M121 196C84 192 62 170 56 138C92 142 116 160 121 196Z" fill="#2F6B4F" />
      <Path d="M121 196C98 176 78 156 56 138C62 170 84 192 121 196Z" fill="#245740" />
      <Path d="M121 220C150 214 176 194 184 164C150 166 124 186 121 220Z" fill="#2F6B4F" />
      {PETALS.map((fill, i) => (
        <Ellipse key={i} cx={118} cy={50} rx={19} ry={34} fill={fill} transform={`rotate(${i * 45} 118 86)`} />
      ))}
      <Circle cx={118} cy={86} r={19} fill="#E8C65A" />
      <Path d="M118 67A19 19 0 0 1 118 105A24 24 0 0 0 118 67Z" fill="#C79F38" />
    </Svg>
  );
}
