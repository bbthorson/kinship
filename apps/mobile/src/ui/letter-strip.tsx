import { useRef, useState } from 'react';
import { type GestureResponderEvent, View } from 'react-native';
import { Text } from './text';
import { useTheme } from './theme';

const MIN_LETTER = 13;

/**
 * Slide or tap to jump to a letter. Screen readers skip it, since search and
 * the letter headings do the same job.
 */
export function LetterStrip({ letters, onPick }: { letters: readonly string[]; onPick: (letter: string) => void }) {
  const t = useTheme();
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState<string>();
  const last = useRef<string>(undefined);
  const fits = height / letters.length >= MIN_LETTER;

  const move = (e: GestureResponderEvent) => {
    const i = Math.floor((e.nativeEvent.locationY / height) * letters.length);
    const letter = letters[Math.max(0, Math.min(letters.length - 1, i))];
    if (!letter || letter === last.current) return;
    last.current = letter;
    setActive(letter);
    onPick(letter);
  };
  const end = () => {
    last.current = undefined;
    setActive(undefined);
  };

  return (
    <View
      onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
      pointerEvents={fits ? 'auto' : 'none'}
      importantForAccessibility="no-hide-descendants"
      onStartShouldSetResponder={() => true}
      onResponderTerminationRequest={() => false}
      onResponderGrant={move}
      onResponderMove={move}
      onResponderRelease={end}
      onResponderTerminate={end}
      style={{ position: 'absolute', right: 4, top: 4, bottom: 4, width: 36, borderRadius: 18, backgroundColor: fits ? t.surface : 'transparent' }}
    >
      {/* Touches must land on the strip itself, or their position is measured from a letter. */}
      <View pointerEvents="none" style={{ flex: 1 }}>
        {fits
          ? letters.map((letter) => (
              <View key={letter} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
                <Text allowFontScaling={false} style={{ color: letter === active ? t.text : t.accent, fontSize: 13, lineHeight: 15, fontWeight: letter === active ? '700' : '600' }}>{letter}</Text>
              </View>
            ))
          : null}
      </View>
    </View>
  );
}
