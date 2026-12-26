import { useState } from 'react';
import { Pressable, type TextInputProps, View } from 'react-native';
import { at, type Entry, kindLabel, kindsOf, type Kind, type ListName } from '../contacts/form';
import { Button } from './button';
import { TextField } from './field';
import { Icon } from './icon';
import { Text } from './text';
import { useTheme } from './theme';

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(Date.UTC(2000, m, 1)));
const monthName = (month: string, style: 'long' | 'short') => MONTHS[Number(month) - 1]?.toLocaleDateString(undefined, { timeZone: 'UTC', month: style }) ?? 'Month';

const wrap = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;

function KindPicker({ list, kind, onChange }: { list: ListName; kind: Kind; onChange: (k: Kind) => void }) {
  const t = useTheme();
  const pick = (selected: boolean) => ({ selected, ...(selected ? { color: t.onAccent, background: t.accent } : { color: t.text, background: t.background }) });
  return (
    <>
      <View accessibilityRole="radiogroup" style={wrap}>
        {kindsOf(list).map(([type, label]) => <Button key={type} label={label} {...pick(kind.type === type)} onPress={() => onChange({ type })} />)}
        <Button label="Custom" {...pick(kind.type === '0')} onPress={() => onChange({ type: '0', label: kind.label })} />
      </View>
      {kind.type === '0' ? <TextField label="Your own label" value={kind.label ?? ''} onChangeText={(label) => onChange({ type: '0', label })} background={t.background} autoCapitalize="sentences" maxLength={40} /> : null}
    </>
  );
}

function DateFields({ entry, set }: { entry: Entry; set: (field: string, value: string) => void }) {
  const t = useTheme();
  const month = at(entry.fields, 'month');
  const [open, setOpen] = useState(false);
  return (
    <>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={month ? `Month, ${monthName(month, 'long')}` : 'Month'}
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          style={{ flex: 1.4, minHeight: 56, borderRadius: 16, paddingHorizontal: 14, justifyContent: 'center', backgroundColor: t.background }}
        >
          <Text numberOfLines={1} style={{ color: month ? t.text : t.muted }}>{monthName(month, 'long')}</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <TextField label="Day" value={at(entry.fields, 'day')} onChangeText={(v) => set('day', v)} background={t.background} keyboardType="number-pad" maxLength={2} />
        </View>
        <View style={{ flex: 1.2 }}>
          <TextField label="Year" value={at(entry.fields, 'year')} onChangeText={(v) => set('year', v)} background={t.background} keyboardType="number-pad" maxLength={4} />
        </View>
      </View>
      {open ? (
        <View accessibilityRole="radiogroup" style={wrap}>
          {MONTHS.map((_, i) => {
            const value = String(i + 1);
            const on = value === month;
            return (
              <Button
                key={value} label={monthName(value, 'short')} name={monthName(value, 'long')} selected={on} color={on ? t.onAccent : t.text} background={on ? t.accent : t.background} style={{ flexBasis: '22%', flexGrow: 1, paddingHorizontal: 8 }}
                onPress={() => {
                  set('month', value);
                  setOpen(false);
                }}
              />
            );
          })}
        </View>
      ) : null}
    </>
  );
}

const INPUTS: Record<Exclude<ListName, 'dates'>, { field: string; label: string; props?: TextInputProps }[]> = {
  phones: [{ field: 'value', label: 'Phone number', props: { keyboardType: 'phone-pad' } }],
  emails: [{ field: 'value', label: 'Email address', props: { keyboardType: 'email-address' } }],
  addresses: [
    { field: 'street', label: 'Street', props: { multiline: true, autoCapitalize: 'words' } },
    { field: 'city', label: 'City', props: { autoCapitalize: 'words' } },
    { field: 'region', label: 'State or region', props: { autoCapitalize: 'words' } },
    { field: 'postcode', label: 'Postcode', props: { autoCapitalize: 'characters' } },
    { field: 'country', label: 'Country', props: { autoCapitalize: 'words' } },
  ],
  nicknames: [{ field: 'value', label: 'Nickname', props: { autoCapitalize: 'words' } }],
  relations: [{ field: 'value', label: 'Name', props: { autoCapitalize: 'words' } }],
  websites: [{ field: 'value', label: 'Website', props: { keyboardType: 'url', autoCapitalize: 'none' } }],
};
const NOUN: Record<ListName, string> = { phones: 'phone number', emails: 'email address', addresses: 'address', dates: 'date', nicknames: 'nickname', relations: 'related person', websites: 'website' };

/** One number, email, address or date, with its label and a way to remove it. */
export function EntryFields({ list, entry, problem, onChange, onRemove }: { list: ListName; entry: Entry; problem?: string | undefined; onChange: (e: Entry) => void; onRemove: () => void }) {
  const t = useTheme();
  const [choosing, setChoosing] = useState(false);
  const label = kindLabel(list, entry.kind);
  const set = (field: string, value: string) => onChange({ ...entry, fields: { ...entry.fields, [field]: value } });
  if (entry.keptBy) {
    return (
      <View accessible style={{ gap: 2 }}>
        <Text style={{ color: t.muted, fontSize: 15 }}>{label}</Text>
        <Text>{Object.values(entry.fields).filter(Boolean).join(', ')}</Text>
        <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{entry.keptBy} keeps this one, so it can only be changed there.</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Label: ${label}`} accessibilityState={{ expanded: choosing }} onPress={() => setChoosing(!choosing)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 48, flexShrink: 1 }}>
          <Text numberOfLines={1} style={{ fontWeight: '600', flexShrink: 1 }}>{label}</Text>
          <Icon name="down" color={t.muted} size={18} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Remove this ${NOUN[list]}`} onPress={onRemove} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -12 }}>
          <Icon name="close" color={t.muted} size={20} />
        </Pressable>
      </View>
      {choosing ? <KindPicker list={list} kind={entry.kind} onChange={(kind) => onChange({ ...entry, kind })} /> : null}
      {list === 'dates' ? (
        <DateFields entry={entry} set={set} />
      ) : (
        INPUTS[list].map((i) => <TextField key={i.field} label={i.label} value={at(entry.fields, i.field)} onChangeText={(v) => set(i.field, v)} background={t.background} {...i.props} />)
      )}
      {problem ? <Text accessibilityLiveRegion="polite" style={{ color: t.text, fontSize: 15, fontWeight: '500' }}>{problem}</Text> : null}
    </View>
  );
}
