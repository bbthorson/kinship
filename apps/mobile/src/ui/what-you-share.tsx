import { GROUND_NAME_MAX } from '@kinship/core';
import { Link } from 'expo-router';
import { useState } from 'react';
import { Pressable, ToastAndroid, View } from 'react-native';
import { flowerOf } from '../garden/flowers';
import type { Reachable } from '../journal/match';
import { useJournal } from '../journal/provider';
import { Button } from './button';
import { TextField } from './field';
import { FlowerPicture } from './plant';
import { Text } from './text';
import { useTheme } from './theme';

/** What a friendship runs on: labels the user writes, apart from how close they are (decision 0010). */
export function WhatYouShare({ contact }: { contact: Reachable }) {
  const t = useTheme();
  const { state, setGrounds, addGround } = useJournal();
  const [typed, setTyped] = useState<string>();
  const [busy, setBusy] = useState(false);
  if (state.status !== 'ready') return null;
  const chosen = state.journal.people.get(contact.id)?.grounds ?? [];
  const ids = chosen.map((g) => g.id);

  const save = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch {
      ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const add = () => void save(() => addGround(contact, typed ?? '')).then((ok) => ok && setTyped(undefined));
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  return (
    <View style={{ borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 12, marginTop: 10 }}>
      <View style={{ gap: 2 }}>
        <Text style={{ fontWeight: '600' }}>What do you share?</Text>
        {state.grounds.length === 0 ? <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>Rugby, family, an old job. It decides the flower they grow, and only you see it.</Text> : null}
      </View>
      {state.grounds.length > 0 ? (
        <View style={row}>
          {state.grounds.map((g) => {
            const on = ids.includes(g.id);
            return (
              <Pressable
                key={g.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: busy }}
                accessibilityLabel={g.name}
                disabled={busy}
                onPress={() => void save(() => setGrounds(contact, on ? ids.filter((id) => id !== g.id) : [...ids, g.id]))}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingLeft: 10, paddingRight: 16, borderRadius: 24, backgroundColor: on ? t.accent : t.background, opacity: busy ? 0.5 : pressed ? 0.75 : 1 })}
              >
                <FlowerPicture flower={flowerOf(g.flower)} size={28} />
                <Text style={{ color: on ? t.onAccent : t.text, fontSize: 16, fontWeight: '600', flexShrink: 1 }}>{g.name}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      {chosen.length > 1 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: t.muted, fontSize: 15 }}>Which is it mostly? That one sets their flower.</Text>
          <View accessibilityRole="radiogroup" style={row}>
            {/* In the order of the labels above, so choosing one doesn't move it. */}
            {state.grounds.filter((g) => ids.includes(g.id)).map((g) => {
              const main = g.id === ids[0];
              return (
                <Button
                  key={g.id}
                  label={g.name}
                  name={`Mostly ${g.name}`}
                  selected={main}
                  disabled={busy}
                  {...(main ? { color: t.onAccent, background: t.accent } : { color: t.text, background: t.background })}
                  onPress={() => (main ? undefined : void save(() => setGrounds(contact, [g.id, ...ids.filter((id) => id !== g.id)])))}
                />
              );
            })}
          </View>
        </View>
      ) : null}
      {typed === undefined ? (
        <View style={{ ...row, columnGap: 20 }}>
          <Button label="Add a label" color={t.accent} background="transparent" style={{ paddingHorizontal: 0 }} onPress={() => setTyped('')} />
          {state.grounds.length > 0 ? (
            <Link href="/labels" asChild>
              <Pressable accessibilityRole="button" style={{ minHeight: 48, justifyContent: 'center' }}>
                <Text style={{ color: t.accent, fontSize: 16, fontWeight: '600' }}>Edit labels</Text>
              </Pressable>
            </Link>
          ) : null}
        </View>
      ) : (
        <>
          <TextField label="Label, like Rugby" value={typed} onChangeText={setTyped} background={t.background} autoCapitalize="sentences" maxLength={GROUND_NAME_MAX} autoFocus returnKeyType="done" onSubmitEditing={() => typed.trim() && add()} />
          <View style={row}>
            <Button label="Add" color={t.onAccent} background={t.accent} disabled={busy || !typed.trim()} onPress={add} />
            <Button label="Cancel" color={t.muted} background="transparent" onPress={() => setTyped(undefined)} />
          </View>
        </>
      )}
    </View>
  );
}
