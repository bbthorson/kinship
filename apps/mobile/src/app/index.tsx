import { Link, useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capitalize, mainNumber, smsUrl, telUrl } from '../contacts/format';
import type { ContactSummary } from '../contacts/model';
import { firstName, headline, milestone, type Occasion, pickFeatured, today, upcoming, when } from '../contacts/occasions';
import type { ReadyContacts } from '../contacts/provider';
import { Avatar } from '../ui/avatar';
import { LinkButton } from '../ui/button';
import { ContactsGate } from '../ui/contacts-gate';
import { Flower } from '../ui/flower';
import { Icon } from '../ui/icon';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

const COMING_UP = 3;

function Featured({ occasion, onOpen }: { occasion: Occasion; onOpen: (id: string) => void }) {
  const t = useTheme();
  const { contact } = occasion;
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
          <LinkButton label="Call" icon="call" name={`Call ${contact.displayName}`} url={telUrl(number)} color={t.onCardStrong} background={t.cardStrong} />
          <LinkButton label="Message" icon="message" name={`Message ${contact.displayName}`} url={smsUrl(number)} color={t.cardStrong} background={t.onCardStrong} />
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

function Home({ index, datesSkipped }: ReadyContacts) {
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

  const heading = { fontSize: 17, fontWeight: '600' } as const;
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 16, gap: 24 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700', marginBottom: -8 }}>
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
            <Text style={{ color: t.muted, lineHeight: 24 }}>Star someone in your phone's contacts app and they'll show up here.</Text>
          )}
        </View>
        {datesSkipped > 0 ? (
          <Text style={{ color: t.muted, fontSize: 14 }}>
            {datesSkipped === 1 ? "1 contact has a date Kinship can't read." : `${datesSkipped} contacts have a date Kinship can't read.`}
          </Text>
        ) : null}
      </ScrollView>
      <View style={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: insets.bottom + 12 }}>
        <Link href="/everyone" asChild>
          <Pressable accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 20, borderRadius: 28, backgroundColor: t.surface }}>
            <Icon name="search" color={t.muted} />
            <Text style={{ color: t.muted }}>Search {index.length.toLocaleString()} {index.length === 1 ? 'contact' : 'contacts'}</Text>
          </Pressable>
        </Link>
      </View>
    </View>
  );
}

export default function HomeScreen() {
  return <ContactsGate>{(ready) => <Home {...ready} />}</ContactsGate>;
}
