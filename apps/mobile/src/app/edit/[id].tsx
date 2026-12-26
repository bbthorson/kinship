import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { homeCopy, planEdit, toForm, unreadableDates } from '../../contacts/form';
import { loadDetail } from '../../contacts/native';
import { useContacts } from '../../contacts/provider';
import { keeperName, type StoredContact } from '../../contacts/stored';
import { readStored, saveContact } from '../../contacts/writer';
import { useJournal } from '../../journal/provider';
import { ContactEditor } from '../../ui/contact-editor';
import { Header } from '../../ui/header';
import { Message } from '../../ui/message';
import { useTheme } from '../../ui/theme';

function Editor({ id, stored, startAgain }: { id: string; stored: StoredContact; startAgain: () => void }) {
  const router = useRouter();
  const { reload } = useContacts();
  const { state: journal, contactEdited } = useJournal();
  // Who this is in Kinship, found before the edit can change every detail that finds them.
  const [personId] = useState(() => (journal.status === 'ready' ? journal.journal.matches.personOf.get(id) : undefined));
  const before = useMemo(() => toForm(stored), [stored]);
  const odd = unreadableDates(stored);

  const onSaved = async (savedId: string) => {
    const now = await loadDetail(savedId).catch(() => null);
    if (personId && now) await contactEdited(personId, now.contact).catch(() => console.warn('could not refresh saved details'));
    void reload();
    router.back();
    if (savedId !== id) router.replace({ pathname: '/contact/[id]', params: { id: savedId } });
  };
  return (
    <ContactEditor
      title="Edit contact"
      before={before}
      initial={before}
      self={id}
      footnote={odd > 0 ? `${odd === 1 ? "1 date can't" : `${odd} dates can't`} be read here. Saving leaves it as it is.` : undefined}
      isChanged={(f) => planEdit(stored, f).edits.length > 0}
      leftWith={(f) => planEdit(stored, f).leftWith}
      save={(f) => saveContact(id, planEdit(stored, f))}
      onSaved={(savedId) => void onSaved(savedId)}
      startAgain={startAgain}
    />
  );
}

export default function EditScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [loaded, setLoaded] = useState<{ stored: StoredContact; round: number } | null>();
  const load = useCallback(() => {
    readStored(id).then(
      (stored) => setLoaded((was) => stored && { stored, round: (was?.round ?? 0) + 1 }),
      () => setLoaded(null),
    );
  }, [id]);
  useEffect(load, [load]);

  if (loaded && homeCopy(loaded.stored)) return <Editor key={loaded.round} id={id} stored={loaded.stored} startAgain={load} />;
  const keeper = keeperName(loaded?.stored.raws[0]?.accountType);
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      {loaded === undefined ? (
        <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contact" />
      ) : loaded === null ? (
        <Message title="Couldn't open this contact" body="It may have been deleted or merged with another contact." />
      ) : (
        <Message title={`${keeper} keeps this contact`} body="It can only be changed there." />
      )}
    </View>
  );
}
