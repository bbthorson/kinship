import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatAddress, formatDate, formatLabel } from '../contacts/format';
import { nameChoices, preview, tooManyCopies, toPart } from '../contacts/merge';
import type { ContactDetail } from '../contacts/model';
import { loadDetail } from '../contacts/native';
import { useContacts } from '../contacts/provider';
import { describeCopy, type StoredContact } from '../contacts/stored';
import { mergeContacts } from '../contacts/writer';
import { describeWhen, type Person, personAfterMerge } from '../journal/journal';
import { useJournal } from '../journal/provider';
import { describeRhythm, RING_LABELS } from '../journal/setup';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Header } from '../ui/header';
import { Icon } from '../ui/icon';
import { Message } from '../ui/message';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

interface Candidate {
  contact: ContactDetail;
  stored: StoredContact;
}

const WENT_WRONG = {
  changed: 'One of these contacts changed on your phone, so nothing was merged. Go back and try again.',
  'not-editable': "Android doesn't allow merging these. Nothing was changed.",
  denied: 'Kinship needs your OK to change contacts. Nothing was merged.',
  never: 'Kinship may not change contacts. To allow it, open Settings, then Permissions, then Contacts.',
  failed: "Android couldn't merge these. Nothing was changed.",
};

/** Everything the merged contact will show, one line each. */
function linesOf(c: ContactDetail): { label: string; value: string }[] {
  const line = (label: string, value: string | undefined) => (value ? [{ label, value }] : []);
  return [
    ...c.phones.flatMap((p) => line(formatLabel(p.label, 'Phone'), p.number)),
    ...c.emails.flatMap((e) => line(formatLabel(e.label, 'Email'), e.address)),
    ...c.dates.flatMap((d) => (d.date ? line(formatLabel(d.label, 'Date'), formatDate(d.date)) : [])),
    ...c.addresses.flatMap((a) => line(formatLabel(a.label, 'Address'), formatAddress(a))),
    ...c.works.flatMap((w) => line('Work', w)),
    ...c.notes.flatMap((n) => line('Note', n)),
    ...c.extraNames.flatMap((n) => line(formatLabel(n.label, 'Nickname'), n.name)),
    ...c.relations.flatMap((r) => line(formatLabel(r.label, 'Related person'), r.name)),
    ...c.urlAddresses.flatMap((u) => line(formatLabel(u.label, 'Website'), u.url)),
  ];
}

function linesInKinship(p: Person): { label: string; value: string }[] {
  const rhythm = p.evergreen ? 'Never fades' : p.rhythmDays !== undefined ? describeRhythm(p.rhythmDays) : undefined;
  return [
    { label: 'Ring', value: RING_LABELS[p.ring] },
    ...(rhythm ? [{ label: 'Rhythm', value: rhythm }] : []),
    ...(p.lastTalkedAt === undefined ? [] : [{ label: 'Last talked', value: describeWhen(p.lastTalkedAt, Date.now()) }]),
    ...(p.grounds.length > 0 ? [{ label: 'What you share', value: p.grounds.map((g) => g.name).join(', ') }] : []),
    ...(p.next ? [{ label: 'Ask next time', value: p.next }] : []),
    ...(p.account ? [{ label: 'Bluesky', value: `@${p.account.handle}` }] : []),
  ];
}

const keepers = (s: StoredContact): string => [...new Set(s.raws.map(describeCopy))].join(' and ');

function Lines({ lines }: { lines: { label: string; value: string }[] }) {
  const t = useTheme();
  return lines.map(({ label, value }) => (
    <View key={`${label} ${value}`} accessible style={{ borderTopWidth: 1, borderTopColor: t.line, paddingVertical: 10 }}>
      <Text style={{ color: t.muted, fontSize: 14 }}>{label}</Text>
      <Text style={{ lineHeight: 23 }}>{value}</Text>
    </View>
  ));
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 10, marginTop: 14 }}>
      <Text accessibilityRole="header" style={{ fontSize: 17, fontWeight: '600' }}>{title}</Text>
      {children}
    </View>
  );
}

function Merge({ all, startTicked, manual }: { all: Candidate[]; startTicked: boolean; manual: boolean }) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state: contactsState, reload } = useContacts();
  const { state: journal, planMerge, mergeDone, mergeOver, setNotSame } = useJournal();
  const [ticked, setTicked] = useState(() => new Set(startTicked ? all.map((c) => c.contact.id) : []));
  const [nameRow, setNameRow] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<keyof typeof WENT_WRONG>();

  const chosen = all.filter((c) => ticked.has(c.contact.id));
  const enough = chosen.length > 1;
  const overLimit = tooManyCopies(chosen);
  const names = nameChoices(chosen);
  const name = names.find((n) => n.nameRow === nameRow) ?? names[0];
  const merged = enough ? preview(chosen.map((c) => c.contact), name?.name ?? chosen[0]?.contact.displayName ?? '') : null;
  const contacts = useMemo(() => (contactsState.status === 'ready' ? contactsState.index.map((i) => i.contact) : []), [contactsState]);
  const known = merged && journal.status === 'ready' ? personAfterMerge(journal, contacts, chosen.map((c) => c.contact.id), merged, Date.now()) : undefined;
  const photos = chosen.filter((c) => c.contact.image ?? c.contact.thumbnail).length;

  const toggle = (id: string) => {
    setFailed(undefined);
    setTicked((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  };

  const merge = async () => {
    setBusy(true);
    const parts = chosen.map((c) => ({ ...toPart(c.stored), contactId: c.contact.id }));
    const mergeId = await planMerge(parts).catch(() => undefined);
    const result = mergeId === undefined ? undefined : await mergeContacts(parts.map(({ raws, nameRow: row }) => ({ raws, nameRow: row })), name?.nameRow ?? null).catch(() => undefined);
    if (mergeId === undefined || !result?.ok) {
      setBusy(false);
      if (mergeId !== undefined) await mergeOver(mergeId).catch(() => console.warn('could not forget a failed merge'));
      setFailed(result && !result.ok ? result.reason : 'failed');
      return;
    }
    // From here on it is merged, whatever else fails.
    const now = await loadDetail(result.id).catch(() => null);
    if (now) await mergeDone(mergeId, now.contact).catch(() => console.warn('could not refresh saved details'));
    void reload();
    router.replace({ pathname: '/contact/[id]', params: { id: result.id } });
    ToastAndroid.show('Merged', ToastAndroid.SHORT);
  };

  const different = async () => {
    try {
      await setNotSame(all.map((c) => c.contact.id));
      router.back();
    } catch {
      ToastAndroid.show("Couldn't save that. Try again.", ToastAndroid.SHORT);
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 24, gap: 10 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700' }}>
          {manual ? 'Merge these contacts?' : 'Same person?'}
        </Text>
        <Text style={{ color: t.muted, lineHeight: 24, marginBottom: 6 }}>
          {manual ? 'Check everything below. Nothing is deleted, and you can undo it.' : 'Tick the ones that are.'}
        </Text>
        {all.map(({ contact, stored }) => {
          const on = ticked.has(contact.id);
          const detail = contact.phones.find((p) => p.number)?.number ?? contact.emails.find((e) => e.address)?.address;
          return (
            <Pressable
              key={contact.id}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on, disabled: busy }}
              accessibilityLabel={`${contact.displayName}, ${detail ?? ''}, saved in ${keepers(stored)}`}
              disabled={busy}
              onPress={() => toggle(contact.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderRadius: 22, backgroundColor: t.surface, padding: 14 }}
            >
              <Avatar name={contact.displayName} uri={contact.thumbnail} size={48} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '600', lineHeight: 23 }}>{contact.displayName}</Text>
                {detail && detail !== contact.displayName ? <Text style={{ color: t.muted, fontSize: 15 }}>{detail}</Text> : null}
                <Text style={{ color: t.muted, fontSize: 15 }}>{keepers(stored)}</Text>
              </View>
              <View style={{ width: 28, height: 28, borderRadius: 10, alignItems: 'center', justifyContent: 'center', borderWidth: on ? 0 : 2, borderColor: t.muted, backgroundColor: on ? t.accent : 'transparent' }}>
                {on ? <Icon name="check" color={t.onAccent} size={18} /> : null}
              </View>
            </Pressable>
          );
        })}
        {enough && names.length > 1 ? (
          <Section title="Which name?">
            <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {names.map((n) => <Button key={n.nameRow} label={n.name} selected={n === name} disabled={busy} color={n === name ? t.onAccent : t.text} background={n === name ? t.accent : t.surface} onPress={() => setNameRow(n.nameRow)} />)}
            </View>
          </Section>
        ) : null}
        {merged ? (
          <Section title="After merging">
            <View style={{ borderRadius: 22, backgroundColor: t.surface, paddingHorizontal: 16, paddingBottom: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 16 }}>
                <Avatar name={merged.displayName} uri={merged.image ?? merged.thumbnail} size={56} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 20, lineHeight: 26, fontWeight: '700' }}>{merged.displayName}</Text>
                  {merged.isFavourite ? <Text style={{ color: t.muted, fontSize: 15 }}>Favorite</Text> : null}
                  {photos > 1 ? <Text style={{ color: t.muted, fontSize: 15 }}>Android picks which photo to show</Text> : null}
                </View>
              </View>
              <Lines lines={linesOf(merged)} />
              {known ? <Lines lines={linesInKinship(known)} /> : null}
            </View>
            <Text style={{ color: t.muted, fontSize: 15, lineHeight: 22, paddingHorizontal: 4 }}>
              Your phone will show one contact. Nothing is deleted, and you can undo it at the bottom of the contact's page.
            </Text>
          </Section>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 8, borderTopWidth: 1, borderTopColor: t.line }}>
        {overLimit ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, lineHeight: 21 }}>These contacts have too many copies to merge at once.</Text> : null}
        {failed ? <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, lineHeight: 21 }}>{WENT_WRONG[failed]}</Text> : null}
        {failed === 'never' ? <Button label="Open settings" color={t.accent} background={t.surface} onPress={() => void Linking.openSettings()} /> : null}
        <Button label={enough ? `Merge ${chosen.length} contacts` : 'Merge'} color={t.onAccent} background={t.accent} disabled={!enough || overLimit || busy || journal.status !== 'ready'} style={{ minHeight: 56 }} onPress={() => void merge()} />
        {manual ? (
          <Button label="Cancel" color={t.accent} background="transparent" disabled={busy} onPress={() => router.back()} />
        ) : (
          <Button label={all.length > 2 ? 'All different people' : 'Different people'} color={t.accent} background="transparent" disabled={busy || journal.status !== 'ready'} onPress={() => void different()} />
        )}
      </View>
    </>
  );
}

export default function MergeScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { ids, ticked, manual } = useLocalSearchParams<{ ids: string; ticked?: string; manual?: string }>();
  const [all, setAll] = useState<Candidate[] | null>();

  useEffect(() => {
    let current = true;
    Promise.all(ids.split(',').map((id) => loadDetail(id))).then(
      (found) => current && setAll(found.flatMap((d) => (d?.stored ? [{ contact: d.contact, stored: d.stored }] : []))),
      () => current && setAll(null),
    );
    return () => {
      current = false;
    };
  }, [ids]);

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      {all === undefined ? (
        <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contacts" />
      ) : all === null || all.length < 2 ? (
        <Message title="Couldn't open these contacts" body="They may have changed or been merged already. Go back and try again." />
      ) : (
        <Merge all={all} startTicked={ticked === '1'} manual={manual === '1'} />
      )}
    </View>
  );
}
