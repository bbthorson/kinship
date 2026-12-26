import { TextInput, type TextInputProps } from 'react-native';
import { useTheme } from './theme';

/** A text field. `label` is its placeholder and what a screen reader says. */
export function TextField({ label, background, ...props }: TextInputProps & { label: string; background: string }) {
  const t = useTheme();
  return (
    <TextInput
      autoCorrect={false}
      autoCapitalize="none"
      autoComplete="off"
      {...props}
      accessibilityLabel={label}
      placeholder={label}
      placeholderTextColor={t.muted}
      cursorColor={t.accent}
      style={{ fontFamily: 'Figtree', fontSize: 17, color: t.text, backgroundColor: background, borderRadius: 16, paddingHorizontal: 14, minHeight: 56, ...(props.multiline ? { paddingVertical: 14, minHeight: 96, textAlignVertical: 'top' } : {}) }}
    />
  );
}
