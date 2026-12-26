import { Link, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccount } from '../accounts/provider';
import { uniqueBy } from '../contacts/duplicates';
import { capitalize, mainNumber } from '../contacts/format';
import type { ContactSummary } from '../contacts/model';
import { firstName, headline, milestone, type Occasion, pickFeatured, today, upcoming, when } from '../contacts/occasions';
import { useCall } from '../follow-up/use-call';
import { backupDue } from '../journal/backup-due';
import { describeWhen, type Journal } from '../journal/journal';
import { useJournal } from '../journal/provider';
import { interactions, MAX_SUGGESTIONS, picked } from '../journal/setup';
import { useMessage } from '../messaging/provider';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { useDuplicates } from '../ui/use-duplicates';
import { useNewMatches } from '../accounts/use-new-matches';
import { Flower } from '../ui/flower';
import { GardenScene } from '../ui/garden-scene';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';
import type { ShownContacts } from '../ui/use-shown';
import { Welcome } from '../ui/welcome';

const COMING_UP = 3;

function Featured({ occasion, onOpen }: { occasion: Occasion; onOpen: (id: string) => void }) {
  const t = useTheme();
  const { contact } = occasion;
  const message = useMessage();
  const call = useCall();
  const number = mainNumber(contact.phones);
  // Several contacts can share a first name, so the card always says who this is in full.
  const who = [firstName(contact) === contact.displayName ? undefined : contact.displayName, milestone(occasion)].filter(Boolean).join(' · ');
  return (
    <View style={{ borderRadius: 28, backgroundColor: t.card, overflow: 'hidden', padding: 20, gap: 14 }}>
      <Flower />
      <Pressable accessibilityRole="button" accessibilityHint="Opens this contact" onPress={() => onOpen(contact.id)} style={{ gap: 14, paddingRight: 120 }}>
        <Avatar name={contact.displayName} uri={contact.thumbnail} size={72} />
        <View style={{ gap: 4 }}>
          <Text style={{ color: t.onCard, fontSize: 27, lineHeight: 31, fontWeight: '700' }}>{headline(occasion)}</Text>
          {who ? <Text style={{ color: t.onCard, fontSize: 17 }}>{who}</Text> : null}
        </View>
      </Pressable>
      {number ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          <Button label="Call" icon="call" name={`Call ${contact.displayName}`} onPress={() => call(contact, number)} color={t.onCardStrong} background={t.cardStrong} />
          <Button label="Message" icon="message" name={`Message ${contact.displayName}`} onPress={() => void message(contact, number)} color={t.cardStrong} background={t.onCardStrong} />
        </View>
      ) : null}
    </View>
  );
}

function ComingUp({ occasion, onOpen }: { occasion: Occasion; onOpen: (id: string) => void }) {
  const t = useTheme();
  const years = milestone(occasion);
  const what = occasion.kind === 'other' ? occasion.label : occasion.kind === 'birthday' ? 'Birthday' : 'Anniversary';
  const day = capitalize(when(occasion));
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(occasion.contact.id)}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })}
    >
      <Avatar name={occasion.contact.displayName} uri={occasion.contact.thumbnail} size={48} />
      <View style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ fontWeight: '500' }}>{occasion.contact.displayName}</Text>
        <Text style={{ color: t.muted, fontSize: 15 }}>{[what, day, years].filter(Boolean).join(' · ')}</Text>
      </View>
    </Pressable>
  );
}

function Favorite({ contact, onOpen }: { contact: ContactSummary; onOpen: (id: string) => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={contact.displayName}
      onPress={() => onOpen(contact.id)}
      style={({ pressed }) => ({ width: '25%', alignItems: 'center', gap: 8, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
    >
      <Avatar name={contact.displayName} uri={contact.thumbnail} size={68} />
      <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '500' }}>{firstName(contact)}</Text>
    </Pressable>
  );
}

function Hello({ suggestion, onOpen, onNotNow }: { suggestion: Journal['suggestions'][number]; onOpen: (id: string) => void; onNotNow: (id: string) => void }) {
  const t = useTheme();
  const message = useMessage();
  const call = useCall();
  const { person, reason, ways } = suggestion;
  const { contact, lastTalkedAt } = person;
  const starts = uniqueBy(ways.flatMap((w) => interactions.get(w).start ?? []), (a, b) => a.via === b.via);
  const quiet = lastTalkedAt === undefined ? "You haven't logged a talk yet" : `You last talked ${describeWhen(lastTalkedAt, Date.now())}`;
  const number = mainNumber(contact.phones);
  return (
    <View style={{ borderRadius: 24, backgroundColor: t.surface, padding: 16, gap: 14 }}>
      <Pressable accessibilityRole="button" accessibilityHint="Opens this contact" onPress={() => onOpen(contact.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Avatar name={contact.displayName} uri={contact.thumbnail} size={56} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 18, fontWeight: '600' }}>Say hello to {contact.displayName}?</Text>
          <Text style={{ color: t.muted, fontSize: 15 }}>
            {reason.type === 'text' ? reason.text : reason.type === 'back' ? `${reason.ground} is back. ${quiet}` : quiet}
          </Text>
          {person.next ? <Text numberOfLines={2} style={{ color: t.muted, fontSize: 15 }}>Ask about: {person.next}</Text> : null}
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {starts.map(({ via, label }, i) =>
          number ? (
            <Button
              key={via}
              label={label}
              icon={via}
              name={`${label} ${contact.displayName}`}
              onPress={() => (via === 'call' ? call(contact, number) : void message(contact, number))}
              {...(i === 0 ? { color: t.onAccent, background: t.accent } : { color: t.text, background: t.background })}
            />
          ) : null,
        )}
        <Button label="Not now" name={`Not now for ${contact.displayName}`} color={t.muted} background="transparent" onPress={() => onNotNow(person.id)} />
      </View>
    </View>
  );
}

function backupStatus(state: ReturnType<typeof useJournal>['state']): string {
  if (state.status === 'loading') return '';
  if (state.status === 'error') return "Kinship can't open your rings and notes";
  if (backupDue(state, state.lastBackupAt, Date.now())) return state.lastBackupAt === undefined ? 'Time to make a backup. Your rings and notes are only on this phone' : `Time for a new backup. The last was ${describeWhen(state.lastBackupAt, Date.now())}`;
  if (state.lastBackupAt !== undefined) return `Last backup made ${describeWhen(state.lastBackupAt, Date.now())}`;
  return state.people.length > 0 ? 'Your rings and notes are only on this phone' : 'Restore rings and notes from another phone';
}

function Home({ index, datesSkipped }: ShownContacts) {
  const t = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const open = (id: string) => router.push({ pathname: '/contact/[id]', params: { id } });

  // `index` is new after every reload, including each return to the app, so the day stays right.
  const { favorites, featured, next } = useMemo(() => {
    const contacts = index.map((i) => i.contact);
    const all = upcoming(contacts, today());
    const first = pickFeatured(all);
    return { favorites: contacts.filter((c) => c.isFavourite), featured: first, next: all.filter((o) => o !== first).slice(0, COMING_UP) };
  }, [index]);

  const { state: journal, notNow } = useJournal();
  const duplicates = useDuplicates();
  const { account } = useAccount();
  const fresh = useNewMatches();
  const hello = journal.status === 'ready' ? journal.journal.suggestions.slice(0, MAX_SUGGESTIONS) : [];

  const planted = useMemo(() => (journal.status === 'ready' ? [...journal.journal.people.values()].filter((p) => p.ring !== 'dormant') : []), [journal]);

  const heading = { fontSize: 17, fontWeight: '600' } as const;
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: planted.length > 0 ? t.garden.sky : t.background }}>
      <ScrollView style={{ backgroundColor: t.background }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 24 }}>
        {planted.length > 0 ? (
          <View style={{ marginHorizontal: -20, marginTop: -20 }}>
            <GardenScene people={planted} hello={hello.map((s) => s.person.id)} onOpen={open} onOpenAll={() => router.push('/garden')} />
          </View>
        ) : null}
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700', marginBottom: -8, ...(planted.length > 0 ? { position: 'absolute', top: 20, left: 20, right: 20, pointerEvents: 'none', color: t.garden.name } : {}) }}>
          {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </Text>
        {featured ? (
          <Featured occasion={featured} onOpen={open} />
        ) : (
          <View style={{ borderRadius: 28, backgroundColor: t.surface, padding: 20 }}>
            <Text style={{ color: t.muted, lineHeight: 24 }}>Birthdays and other dates saved in your contacts will show up here.</Text>
          </View>
        )}
        {next.length > 0 ? (
          <View style={{ gap: 4 }}>
            <Text accessibilityRole="header" style={heading}>Coming up</Text>
            {next.map((o) => <ComingUp key={`${o.contact.id} ${o.label} ${o.days}`} occasion={o} onOpen={open} />)}
          </View>
        ) : null}
        <View style={{ gap: 14 }}>
          <Text accessibilityRole="header" style={heading}>Favorites</Text>
          {favorites.length > 0 ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, marginHorizontal: -4 }}>
              {favorites.map((c) => <Favorite key={c.id} contact={c} onOpen={open} />)}
            </View>
          ) : (
            <Text style={{ color: t.muted, lineHeight: 24 }}>Tap the star on someone's page and they'll show up here.</Text>
          )}
        </View>
        {hello.length > 0 ? (
          <View style={{ gap: 14 }}>
            <Text accessibilityRole="header" style={heading}>{picked.definition.label}</Text>
            {hello.map((p) => (
              <Hello key={p.person.id} suggestion={p} onOpen={open} onNotNow={(id) => void notNow(id).catch(() => ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT))} />
            ))}
          </View>
        ) : null}
        <Link href="/accounts" asChild>
          <Pressable accessibilityRole="button" style={{ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, paddingTop: 16, marginBottom: -8 }}>
            <Text style={{ fontWeight: '600' }}>Bluesky</Text>
            <Text style={{ color: t.muted, fontSize: 15 }}>{fresh > 0 ? (fresh === 1 ? '1 more person you know may be on Bluesky' : `${fresh} more people you know may be on Bluesky`) : account.status === 'signed-in' ? `Signed in as @${account.handle}` : 'Find the accounts of people you know'}</Text>
          </Pressable>
        </Link>
        <Link href="/backup" asChild>
          <Pressable accessibilityRole="button" style={{ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, paddingTop: 16 }}>
            <Text style={{ fontWeight: '600' }}>Backup</Text>
            <Text style={{ fontSize: 15, ...(journal.status === 'ready' && backupDue(journal, journal.lastBackupAt, Date.now()) ? { color: t.accent, fontWeight: '600' } : { color: t.muted }) }}>{backupStatus(journal)}</Text>
          </Pressable>
        </Link>
        <Link href="/settings" asChild>
          <Pressable accessibilityRole="button" style={{ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, paddingTop: 16, marginTop: -8 }}>
            <Text style={{ fontWeight: '600' }}>Settings</Text>
            <Text style={{ color: t.muted, fontSize: 15 }}>Accounts on this phone, reminders and posts</Text>
          </Pressable>
        </Link>
        {duplicates && duplicates.length > 0 ? (
          <Link href="/duplicates" asChild>
            <Pressable accessibilityRole="button" style={{ minHeight: 56, justifyContent: 'center', borderTopWidth: 1, borderTopColor: t.line, paddingTop: 16, marginTop: -8 }}>
              <Text style={{ fontWeight: '600' }}>Duplicates</Text>
              <Text style={{ color: t.muted, fontSize: 15 }}>{duplicates.length === 1 ? '1 person may be saved more than once' : `${duplicates.length.toLocaleString()} people may be saved more than once`}</Text>
            </Pressable>
          </Link>
        ) : null}
        {datesSkipped > 0 ? (
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {datesSkipped === 1 ? "1 contact has a date Kinship can't read." : `${datesSkipped} contacts have a date Kinship can't read.`}
          </Text>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12, backgroundColor: t.background, flexDirection: 'row', gap: 10 }}>
        <Link href="/everyone" asChild>
          <Pressable accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 20, borderRadius: 28, backgroundColor: t.surface }}>
            <Icon name="search" color={t.muted} />
            <Text style={{ color: t.muted }}>Search {index.length.toLocaleString()} {index.length === 1 ? 'contact' : 'contacts'}</Text>
          </Pressable>
        </Link>
        <Link href="/add" asChild>
          <Pressable accessibilityRole="button" accessibilityLabel="Add a contact" style={{ width: 56, minHeight: 56, alignItems: 'center', justifyContent: 'center', borderRadius: 28, backgroundColor: t.surface }}>
            <Icon name="add" color={t.accent} size={26} />
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

export default function HomeScreen() {
  const { state } = useJournal();
  if (state.status === 'ready' && !state.welcomed) return <Welcome />;
  return <ContactsGate>{(ready) => <Home {...ready} />}</ContactsGate>;
}
