import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ToastAndroid, View } from 'react-native';
import { mergeBehind } from '../contacts/merge';
import { loadDetail } from '../contacts/native';
import { useContacts } from '../contacts/provider';
import type { StoredContact } from '../contacts/stored';
import { separateContacts } from '../contacts/writer';
import { useJournal } from '../journal/provider';
import { Button } from './button';
import { Text } from './text';
import { useTheme } from './theme';

/** On a contact that was merged here: how to take that back. */
export function MergedFrom({ stored }: { stored: StoredContact }) {
  const t = useTheme();
  const router = useRouter();
  const { reload } = useContacts();
  const { state: journal, mergeOver } = useJournal();
  const [busy, setBusy] = useState(false);
  const merge = journal.status === 'ready' ? mergeBehind(journal.merges, stored) : undefined;
  if (!merge) return null;

  const undo = async () => {
    setBusy(true);
    try {
      const result = await separateContacts(merge.parts);
      if (!result.ok) {
        ToastAndroid.show(result.reason === 'failed' ? "Android couldn't undo that. Nothing was changed." : 'Kinship needs your OK to change contacts', ToastAndroid.LONG);
        return;
      }
      const now = await Promise.all(result.ids.map((id) => (id === null ? null : loadDetail(id).then((d) => d?.contact ?? null, () => null))));
      await mergeOver(merge.id, now);
      void reload();
      ToastAndroid.show('Separated again', ToastAndroid.SHORT);
      const first = result.ids.find((id) => id !== null);
      if (first) router.replace({ pathname: '/contact/[id]', params: { id: first } });
      else router.back();
    } catch {
      ToastAndroid.show("Couldn't finish undoing that. Try again.", ToastAndroid.LONG);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10, borderRadius: 22, backgroundColor: t.surface, padding: 16, marginTop: 14 }}>
      <Text style={{ flexGrow: 1, flexShrink: 1, flexBasis: 160, lineHeight: 23 }}>You merged {merge.parts.length} contacts into this one.</Text>
      <Button label="Undo" name="Undo the merge" color={t.accent} background={t.background} disabled={busy} onPress={() => void undo()} />
    </View>
  );
}
