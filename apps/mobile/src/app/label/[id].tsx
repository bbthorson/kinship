import { GROUND_NAME_MAX, type VaultGround } from '@kinship/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fold } from '../../contacts/search';
import { FLOWERS, flowerOf } from '../../garden/flowers';
import { breakUntil, formatDay, monthsFrom, peopleWith } from '../../garden/labels';
import { useJournal } from '../../journal/provider';
import { BREAK_MONTHS, RHYTHMS } from '../../journal/setup';
import { Avatar } from '../../ui/avatar';
import { Button } from '../../ui/button';
import { TextField } from '../../ui/field';
import { Header } from '../../ui/header';
import { Message } from '../../ui/message';
import { FlowerPicture } from '../../ui/plant';
import { Text } from '../../ui/text';
import { useTheme } from '../../ui/theme';

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text accessibilityRole="header" style={{ fontWeight: '600' }}>{title}</Text>
        {note ? <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{note}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Label({ ground: g }: { ground: VaultGround }) {
  const t = useTheme();
  const router = useRouter();
  const { state, updateGround, setBreak, removeGround } = useJournal();
  const [name, setName] = useState(g.name);
  const [removing, setRemoving] = useState(false);
  if (state.status !== 'ready') return null;

  const save = (work: Promise<unknown>) => void work.catch(() => ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT));
  const now = Date.now();
  const until = breakUntil(g, now);
  const people = peopleWith(state.journal, g.id);
  const typed = name.trim();
  const taken = state.grounds.some((o) => o.id !== g.id && fold(o.name) === fold(typed));
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  const pick = (selected: boolean) => ({ selected, ...(selected ? { color: t.onAccent, background: t.accent } : { color: t.text, background: t.background }) });
  return (
    <>
      <View style={{ alignItems: 'center', gap: 6, marginBottom: 8 }}>
        <FlowerPicture flower={flowerOf(g.flower)} size={104} />
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700', textAlign: 'center' }}>{g.name}</Text>
      </View>
      <Section title="Name">
        <TextField label="Name" value={name} onChangeText={setName} background={t.background} autoCapitalize="sentences" maxLength={GROUND_NAME_MAX} />
        {taken ? <Text accessibilityLiveRegion="polite">You already have a label called {typed}.</Text> : null}
        {typed && typed !== g.name && !taken ? <Button label="Save name" color={t.onAccent} background={t.accent} style={{ alignSelf: 'flex-start' }} onPress={() => save(updateGround(g.id, { name: typed }))} /> : null}
      </Section>
      <Section title="Flower">
        <View accessibilityRole="radiogroup" style={row}>
          {FLOWERS.map((f) => {
            const on = f.id === g.flower;
            return (
              <Pressable
                key={f.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={f.name}
                onPress={() => save(updateGround(g.id, { flower: f.id }))}
                style={{ padding: 5, borderRadius: 18, borderWidth: 3, borderColor: on ? t.accent : 'transparent', backgroundColor: t.background }}
              >
                <FlowerPicture flower={f} size={40} />
              </Pressable>
            );
          })}
        </View>
      </Section>
      <Section title="How often is normal?" note="For people whose main label is this one.">
        <View accessibilityRole="radiogroup" style={row}>
          <Button label="Depends how close" {...pick(g.rhythmDays === undefined)} onPress={() => save(updateGround(g.id, { rhythmDays: undefined }))} />
          {RHYTHMS.map((r) => <Button key={r.days} label={r.label} {...pick(r.days === g.rhythmDays)} onPress={() => save(updateGround(g.id, { rhythmDays: r.days }))} />)}
        </View>
      </Section>
      <Section
        title={until === undefined ? 'Take a break' : `On a break until ${formatDay(until)}`}
        note={until === undefined ? 'Off-season, or summer vacation. Nobody goes quiet or gets suggested until it ends.' : "Nobody goes quiet or gets suggested until then."}
      >
        <View style={row}>
          {until === undefined ? (
            BREAK_MONTHS.map((m) => <Button key={m} label={m === 1 ? '1 month' : `${m} months`} name={`Take a break for ${m === 1 ? '1 month' : `${m} months`}`} color={t.text} background={t.background} onPress={() => save(setBreak(g.id, monthsFrom(now, m)))} />)
          ) : (
            <Button label="End the break" color={t.onAccent} background={t.accent} onPress={() => save(setBreak(g.id, undefined))} />
          )}
        </View>
      </Section>
      {people.length > 0 ? (
        <Section title={people.length === 1 ? '1 person' : `${people.length} people`}>
          {people.map((p) => (
            <Pressable key={p.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/contact/[id]', params: { id: p.contact.id } })} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 48, opacity: pressed ? 0.6 : 1 })}>
              <Avatar name={p.contact.displayName} uri={p.contact.thumbnail} size={44} />
              <Text numberOfLines={1} style={{ flex: 1, fontWeight: '500' }}>{p.contact.displayName}</Text>
            </Pressable>
          ))}
        </Section>
      ) : null}
      {removing ? (
        <Section title={`Delete ${g.name}?`} note="People keep their place and everything you've logged. They only lose this label.">
          <View style={row}>
            <Button label="Delete label" color={t.onAccent} background={t.accent} onPress={() => save(removeGround(g.id).then(() => router.back()))} />
            <Button label="Keep it" color={t.muted} background="transparent" onPress={() => setRemoving(false)} />
          </View>
        </Section>
      ) : (
        <Button label="Delete label" color={t.muted} background="transparent" onPress={() => setRemoving(true)} />
      )}
    </>
  );
}

export default function LabelScreen() {
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { state } = useJournal();
  const ground = state.status === 'ready' ? state.grounds.find((g) => g.id === id) : undefined;
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      {ground ? (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: insets.bottom + 24, gap: 10 }}>
            <Label key={ground.id} ground={ground} />
          </ScrollView>
        </KeyboardAvoidingView>
      ) : state.status === 'ready' ? (
        <Message title="This label is gone" body="It was deleted." />
      ) : null}
    </View>
  );
}
