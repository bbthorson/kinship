import { useMemo } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Svg, { Ellipse, Path, Rect } from 'react-native-svg';
import { drawBird, drawPlant } from '@kinship/garden';
import { firstName } from '../contacts/occasions';
import { layOut, NO_BACK_TOP, NO_FRONT_HEIGHT, SCENE } from '../garden/layout';
import { describePlant, plantOf, toPlantVisual } from '../garden/plant';
import type { Person } from '../journal/journal';
import { Layers } from './plant';
import { Text } from './text';
import { useTheme } from './theme';

interface Props {
  people: readonly Person[];
  /** Kinship ids of people who could use a hello. A bird stands by each. */
  hello: readonly string[];
  onOpen: (contactId: string) => void;
  onOpenAll: () => void;
}

/** Everyone in the rings, the closest in front. The front bed can be tapped one by one, the rest opens the list. */
export function GardenScene({ people, hello, onOpen, onOpenAll }: Props) {
  const t = useTheme();
  const g = t.garden;
  const { width, fontScale } = useWindowDimensions();
  const k = width / SCENE.width;
  const plants = useMemo(() => {
    const now = Date.now();
    return layOut(people).flatMap((spot) => {
      const plant = plantOf(spot.person, now);
      return plant ? [{ ...spot, plant, layers: drawPlant(toPlantVisual(plant), g, spot) }] : [];
    });
  }, [people, g]);
  const front = plants.filter((p) => p.front);
  const top = plants.length > front.length ? 0 : NO_BACK_TOP;
  const height = (front.length > 0 ? SCENE.height : NO_FRONT_HEIGHT) - top;
  const slot = Math.min(...front.slice(1).map((p, i) => p.x - (front[i]?.x ?? 0)), 110) * k;
  return (
    <View style={{ height: height * k, backgroundColor: g.sky }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Your garden, ${people.length === 1 ? '1 person' : `${people.length} people`}. Opens the list`} onPress={onOpenAll}>
        <Svg width={width} height={height * k} viewBox={`0 ${top} ${SCENE.width} ${height}`}>
          <Rect width={SCENE.width} height={SCENE.height} fill={g.sky} />
          {/* Hills run past the edges, which would otherwise show as faint lines. */}
          <Path d="M-4 129L0 128C90 100 180 114 250 122C310 128 350 136 390 128L394 127V450H-4Z" fill={g.far} />
          <Path d="M-4 227L0 226C80 206 150 210 220 216C290 222 340 230 390 220L394 219V450H-4Z" fill={g.near} />
          {front.length > 0 ? <Path d="M-4 341L0 340C90 320 170 330 240 330C310 330 350 322 390 330L394 331V450H-4Z" fill={g.ground} /> : null}
          {plants.map(({ person, x, y, front: named, layers }) => [
            named ? <Ellipse key={`${person.id} shade`} cx={x} cy={y} rx={32} ry={5} fill="#000" opacity={0.13} /> : null,
            <Layers key={person.id} layers={layers} />,
          ])}
          {plants.filter((p) => hello.includes(p.person.id)).map(({ person, x, y, scale }) => <Layers key={person.id} layers={drawBird({ x: x + 48 * scale, y: y - 14 * scale, scale: Math.max(0.17, scale * 0.72) })} />)}
        </Svg>
      </Pressable>
      {front.map(({ person, plant, x, y }) => (
        <Pressable
          key={person.id}
          accessibilityRole="button"
          accessibilityLabel={`${person.contact.displayName}. ${describePlant(plant)}${hello.includes(person.id) ? '. Could use a hello' : ''}`}
          accessibilityHint="Opens this contact"
          onPress={() => onOpen(person.contact.id)}
          style={({ pressed }) => ({ position: 'absolute', left: x * k - slot / 2, width: slot, top: (y - top - 130) * k, height: (height + top - y + 130) * k, justifyContent: 'flex-end', opacity: pressed ? 0.6 : 1 })}
        >
          <Text numberOfLines={1} maxFontSizeMultiplier={Math.min(fontScale, 1.3)} style={{ position: 'absolute', top: 134 * k, left: 0, right: 0, textAlign: 'center', color: g.name, fontSize: 14, fontWeight: '600' }}>
            {firstName(person.contact)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
