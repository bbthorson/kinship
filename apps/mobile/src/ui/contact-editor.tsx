import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Linking, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alreadyWith, canBeFound, type ContactForm, type Entry, type ListName, newEntry, problems } from '../contacts/form';
import { useContacts } from '../contacts/provider';
import { pickContactPhoto, type SaveResult } from '../contacts/writer';
import { Avatar } from './avatar';
import { Button } from './button';
import { EntryFields } from './entry-fields';
import { TextField } from './field';
import { Header } from './header';
import { Text } from './text';
import { useTheme } from './theme';

const ORDER = ['phones', 'emails', 'dates', 'addresses', 'nicknames', 'relations', 'websites'] as const satisfies readonly ListName[];
const LIST_TEXT: Record<ListName, { first: string; more: string }> = {
  phones: { first: 'Phone', more: 'Add another phone' },
  emails: { first: 'Email', more: 'Add another email' },
  dates: { first: 'Birthday', more: 'Add another date' },
  addresses: { first: 'Address', more: 'Add another address' },
  nicknames: { first: 'Nickname', more: 'Add another nickname' },
  relations: { first: 'Related person', more: 'Add another related person' },
  websites: { first: 'Website', more: 'Add another website' },
};

const WENT_WRONG: Record<Extract<SaveResult, { ok: false }>['reason'], string> = {
  changed: 'This contact changed on your phone meanwhile, so nothing was saved or deleted.',
  'not-editable': "The app that keeps this contact doesn't let others change it. Nothing was saved.",
  denied: 'Kinship needs your OK to change contacts. Nothing was saved.',
  never: 'Kinship may not change contacts. To allow it, open Settings, then Permissions, then Contacts.',
  failed: "Android couldn't save that. Nothing was changed.",
};

function Card({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <View style={{ borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 10 }}>{children}</View>;
}

interface EditorProps {
  title: string;
  /** What's stored now, or an empty form for someone new. */
  before: ContactForm;
  initial: ContactForm;
  self?: string;
  /** Whether an existing photo can be removed, or which app keeps it. */
  photo?: { canRemove: boolean; keptBy?: string | undefined };
  /** Said under the form, such as where a new contact is saved. */
  footnote?: string | undefined;
  isChanged: (form: ContactForm) => boolean;
  /** Apps that will keep an old value. */
  leftWith?: (form: ContactForm) => string[];
  save: (form: ContactForm) => Promise<SaveResult>;
  onSaved: (id: string) => void;
  /** Offered under the form for a contact that exists. `warning` says what goes with it. */
  remove?: { warning: string; run: () => Promise<{ ok: true } | Extract<SaveResult, { ok: false }>>; done: () => void };
  /** Reads the contact again, dropping what was typed. */
  startAgain?: () => void;
}

export function ContactEditor({ title, before, initial, self, photo, footnote, isChanged, leftWith, save, onSaved, remove, startAgain }: EditorProps) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { state } = useContacts();
  const [form, setForm] = useState(initial);
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [failed, setFailed] = useState<keyof typeof WENT_WRONG>();

  const changed = isChanged(form);
  const found = useMemo(() => problems(form, before), [form, before]);
  const contacts = state.status === 'ready' ? state.index : undefined;
  const twin = useMemo(() => (contacts ? alreadyWith(form, before, contacts.map((i) => i.contact), self) : undefined), [form, before, contacts, self]);
  const keepers = changed ? (leftWith?.(form) ?? []) : [];
  const nameless = !canBeFound(form);
  const photoName = [form.name.first, form.name.last].map((s) => s.trim()).filter(Boolean).join(' ') || form.work.company.trim() || '?';
  const shownPhoto = form.photo.kind === 'set' ? form.photo.uri : form.photo.kind === 'keep' ? form.photo.uri : undefined;

  const edit = (patch: Partial<ContactForm>) => {
    setLeaving(false);
    setDeleting(false);
    setFailed(undefined);
    setForm((f) => ({ ...f, ...patch }));
  };
  const back = useCallback(() => (changed && !busy && !leaving ? setLeaving(true) : busy ? undefined : router.back()), [changed, busy, leaving, router]);

  const choosePhoto = async () => {
    try {
      const uri = await pickContactPhoto();
      if (uri) edit({ photo: { kind: 'set', uri } });
    } catch {
      ToastAndroid.show("Couldn't open that photo", ToastAndroid.SHORT);
    }
  };

  const submit = async () => {
    setTried(true);
    if (nameless || found.size > 0) return;
    setBusy(true);
    const result = await save(form).catch((): SaveResult => ({ ok: false, reason: 'failed' }));
    setBusy(false);
    if (!result.ok) return setFailed(result.reason);
    ToastAndroid.show(result.exact ? 'Saved' : 'Saved, but Android changed part of it. Check the details.', result.exact ? ToastAndroid.SHORT : ToastAndroid.LONG);
    onSaved(result.id);
  };

  const erase = async () => {
    if (!remove) return;
    setBusy(true);
    const result = await remove.run().catch((): { ok: false; reason: 'failed' } => ({ ok: false, reason: 'failed' }));
    setBusy(false);
    if (result.ok) return remove.done();
    setDeleting(false);
    setFailed(result.reason);
  };

  const addTo = (name: ListName) => edit({ [name]: [...form[name], newEntry(name, name === 'dates' && form.dates.some((e) => e.kind.type === '3') ? '1' : undefined)] });
  const list = (name: ListName) => {
    const entries = form[name];
    if (entries.length === 0) return null;
    const put = (next: Entry[]) => edit({ [name]: next });
    return (
      <Card key={name}>
        {entries.map((e) => (
          <EntryFields key={e.key} list={name} entry={e} problem={tried ? found.get(e.key) : undefined} onChange={(next) => put(entries.map((o) => (o.key === e.key ? next : o)))} onRemove={() => put(entries.filter((o) => o.key !== e.key))} />
        ))}
        <Button label={LIST_TEXT[name].more} icon="add" color={t.accent} background="transparent" style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} onPress={() => addTo(name)} />
      </Card>
    );
  };
  const empty = ORDER.filter((name) => form[name].length === 0);
  const named = (field: 'prefix' | 'first' | 'middle' | 'last' | 'suffix', label: string, always = false) =>
    always || before.name[field] ? <TextField label={label} value={form.name[field]} onChangeText={(v) => edit({ name: { ...form.name, [field]: v } })} background={t.background} autoCapitalize="words" /> : null;

  const say = (text: string) => <Text accessibilityLiveRegion="polite" style={{ fontSize: 15, lineHeight: 21 }}>{text}</Text>;
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header onBack={back} />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 16, gap: 10 }}>
          <Text accessibilityRole="header" style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', marginBottom: 6 }}>{title}</Text>
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <Avatar name={photoName} uri={shownPhoto} size={72} />
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                <Button label={shownPhoto ? 'Change photo' : 'Add photo'} color={t.accent} background={t.background} disabled={busy} onPress={() => void choosePhoto()} />
                {form.photo.kind === 'set' ? (
                  <Button label="Remove" name="Remove photo" color={t.muted} background="transparent" disabled={busy} onPress={() => edit({ photo: photo?.canRemove ? { kind: 'remove' } : before.photo })} />
                ) : form.photo.kind === 'keep' && shownPhoto && photo?.canRemove ? (
                  <Button label="Remove" name="Remove photo" color={t.muted} background="transparent" disabled={busy} onPress={() => edit({ photo: { kind: 'remove' } })} />
                ) : form.photo.kind === 'remove' ? (
                  <Button label="Keep old photo" color={t.accent} background="transparent" disabled={busy} onPress={() => edit({ photo: before.photo })} />
                ) : null}
              </View>
            </View>
            {photo?.keptBy && form.photo.kind === 'keep' ? (
              <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{photo.keptBy} keeps this photo. Choosing a new one shows yours instead.</Text>
            ) : null}
          </Card>
          <Card>
            {named('prefix', 'Title, such as Dr.')}
            {named('first', 'First name', true)}
            {named('middle', 'Middle name')}
            {named('last', 'Last name', true)}
            {named('suffix', 'Suffix, such as Jr.')}
          </Card>
          {ORDER.map(list)}
          {empty.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {empty.map((name) => <Button key={name} label={LIST_TEXT[name].first} name={`Add ${LIST_TEXT[name].first.toLowerCase()}`} icon="add" color={t.accent} background={t.surface} onPress={() => addTo(name)} />)}
            </View>
          ) : null}
          <Card>
            <TextField label="Company" value={form.work.company} onChangeText={(company) => edit({ work: { ...form.work, company } })} background={t.background} autoCapitalize="words" />
            <TextField label="Job title" value={form.work.title} onChangeText={(value) => edit({ work: { ...form.work, title: value } })} background={t.background} autoCapitalize="sentences" />
            <TextField label="Note" value={form.note.note} onChangeText={(note) => edit({ note: { note } })} background={t.background} autoCapitalize="sentences" autoCorrect multiline />
          </Card>
          {footnote ? <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, paddingHorizontal: 4 }}>{footnote}</Text> : null}
          {remove ? <Button label="Delete contact" color={t.muted} background="transparent" disabled={busy} style={{ alignSelf: 'flex-start', paddingHorizontal: 4 }} onPress={() => (setFailed(undefined), setLeaving(false), setDeleting(true))} /> : null}
        </ScrollView>
        <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, gap: 10, borderTopWidth: 1, borderTopColor: t.line }}>
          {deleting && remove ? (
            <>
              {say(remove.warning)}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Keep" color={t.onAccent} background={t.accent} disabled={busy} style={{ flex: 1, minHeight: 56 }} onPress={() => setDeleting(false)} />
                <Button label={busy ? 'Deleting…' : 'Delete'} color={t.text} background={t.surface} disabled={busy} style={{ minHeight: 56 }} onPress={() => void erase()} />
              </View>
            </>
          ) : leaving ? (
            <>
              {say(before === initial ? 'Leave without saving your changes?' : 'Leave without saving this contact?')}
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button label="Keep editing" color={t.onAccent} background={t.accent} style={{ flex: 1, minHeight: 56 }} onPress={() => setLeaving(false)} />
                <Button label="Discard" color={t.text} background={t.surface} style={{ minHeight: 56 }} onPress={() => router.back()} />
              </View>
            </>
          ) : (
            <>
              {failed ? say(WENT_WRONG[failed]) : null}
              {failed === 'changed' && startAgain ? <Button label="Show the new version" color={t.accent} background={t.surface} onPress={startAgain} /> : null}
              {failed === 'never' ? <Button label="Open settings" color={t.accent} background={t.surface} onPress={() => void Linking.openSettings()} /> : null}
              {tried && nameless ? say('Add a name, a number or an email first.') : tried && found.size > 0 ? say('Something above needs fixing first.') : null}
              {twin ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>{say(`${twin.displayName} already has this in your contacts.`)}</View>
                  <Button label="Open" name={`Open ${twin.displayName}`} color={t.accent} background={t.surface} onPress={() => router.push({ pathname: '/contact/[id]', params: { id: twin.id } })} />
                </View>
              ) : null}
              {keepers.length > 0 ? say(`${keepers.join(' and ')} will still have the old version, so you may see both.`) : null}
              <Button label={busy ? 'Saving…' : 'Save'} disabled={!changed || busy} color={t.onAccent} background={t.accent} style={{ minHeight: 56 }} onPress={() => void submit()} />
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}
