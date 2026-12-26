import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { capitalize, formatAddress, formatDate, formatLabel, mailUrl, mainNumber, mapUrl, webUrl } from '../../contacts/format';
import type { ContactDetail } from '../../contacts/model';
import { loadDetail } from '../../contacts/native';
import { milestone, type Occasion, today, upcoming, when } from '../../contacts/occasions';
import { useContacts } from '../../contacts/provider';
import { starContact } from '../../contacts/writer';
import { useCall } from '../../follow-up/use-call';
import { useJournal } from '../../journal/provider';
import { CHANNELS } from '../../messaging/channels';
import { useMessage } from '../../messaging/provider';
import { Avatar } from '../../ui/avatar';
import { Button, LinkButton } from '../../ui/button';
import { BlueskyAccount } from '../../ui/bluesky-account';
import { Header } from '../../ui/header';
import { MergedFrom } from '../../ui/merged-from';
import { Icon } from '../../ui/icon';
import { WhatYouShare } from '../../ui/what-you-share';
import { KeepInTouch } from '../../ui/keep-in-touch';
import { Message } from '../../ui/message';
import { Text } from '../../ui/text';
import { useTheme } from '../../ui/theme';

function DateTile({ occasion }: { occasion: Occasion }) {
  const t = useTheme();
  const soon = occasion.days < 7;
  const color = soon ? t.onPetal : t.text;
  const day = capitalize(when(occasion));
  return (
    <View accessible style={{ flexGrow: 1, flexBasis: '45%', borderRadius: 22, padding: 16, backgroundColor: soon ? t.petal : t.surface }}>
      <Text style={{ color, fontSize: 15, fontWeight: '500' }}>{occasion.label}</Text>
      <Text style={{ color, fontSize: 23, fontWeight: '700', marginTop: 4 }}>{day}</Text>
      {occasion.years !== undefined ? <Text style={{ color, fontSize: 15 }}>{milestone(occasion)}</Text> : null}
    </View>
  );
}

function Field({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.line }}>
      <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140 }}>
        <Text style={{ color: t.muted, fontSize: 14 }}>{label}</Text>
        <Text selectable style={{ lineHeight: 24 }}>{value}</Text>
      </View>
      {children}
    </View>
  );
}

function Details({ contact, datesSkipped }: { contact: ContactDetail; datesSkipped: boolean }) {
  const t = useTheme();
  const small = { color: t.accent, background: t.surface, style: { paddingHorizontal: 16, borderRadius: 24 } };
  const [work, ...moreWork] = contact.works;
  const message = useMessage();
  const call = useCall();
  const { state: journal } = useJournal();
  const person = journal.status === 'ready' ? journal.journal.people.get(contact.id) : undefined;
  const linked = person?.account !== undefined;
  const usualId = person?.messageWith;
  const usual = CHANNELS.find((c) => c.id === usualId);
  const main = mainNumber(contact.phones);
  const address = contact.emails.find((e) => e.address)?.address;
  const occasions = upcoming([contact], today());
  // The big buttons cover the only number, so its row doesn't repeat them.
  const several = contact.phones.filter((p) => p.number).length > 1;
  const born = contact.dates.find((d) => d.label?.toLowerCase() === 'birthday' && d.date?.year && milestoneKnown(occasions))?.date;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        <Avatar name={contact.displayName} uri={contact.image ?? contact.thumbnail} size={104} />
        <View style={{ flex: 1, gap: 6 }}>
          <Text accessibilityRole="header" selectable style={{ fontSize: 30, lineHeight: 34, fontWeight: '700' }}>{contact.displayName}</Text>
          {work && work !== contact.displayName ? <Text style={{ color: t.muted, fontSize: 16 }}>{work}</Text> : null}
        </View>
      </View>
      {main || address ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 22 }}>
          {main ? (
            <>
              <Button label="Call" icon="call" name={`Call ${main}`} onPress={() => call(contact, main)} color={t.onAccent} background={t.accent} style={{ flexGrow: 1, minHeight: 56 }} />
              <Button label="Message" icon="message" name={`Message ${main}`} onPress={() => void message(contact, main)} color={t.text} background={t.surface} style={{ flexGrow: 1, minHeight: 56 }} />
            </>
          ) : address ? (
            <LinkButton label="Email" icon="mail" name={`Email ${address}`} url={mailUrl(address)} color={t.onAccent} background={t.accent} style={{ flexGrow: 1, minHeight: 56 }} />
          ) : null}
        </View>
      ) : null}
      {main && usual ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10, paddingLeft: 4 }}>
          <Text style={{ color: t.muted, fontSize: 15 }}>Messages open in {usual.id === 'sms' ? 'your texting app' : usual.label}</Text>
          <Button label="Change" name="Change the messaging app" color={t.accent} background="transparent" style={{ paddingHorizontal: 4 }} onPress={() => void message(contact, main, { choose: true })} />
        </View>
      ) : null}
      {occasions.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 }}>
          {occasions.map((o) => <DateTile key={`${o.label} ${o.days}`} occasion={o} />)}
        </View>
      ) : null}
      <KeepInTouch contact={contact} />
      {/* Their posts are something to talk about, so once there's an account it goes first. */}
      {linked ? <BlueskyAccount contact={contact} /> : null}
      <WhatYouShare contact={contact} />
      {linked ? null : <BlueskyAccount contact={contact} />}
      {datesSkipped ? <Text style={{ color: t.muted, fontSize: 14, marginTop: 10 }}>This contact has a date Kinship can't read.</Text> : null}
      <View style={{ marginTop: 22 }}>
        {contact.notes.map((n) => <Field key={n} label="Note" value={n} />)}
        {moreWork.map((w) => <Field key={w} label="Work" value={w} />)}
        {contact.phones.map((p) =>
          p.number ? (
            <Field key={p.id} label={formatLabel(p.label, 'Phone')} value={p.number}>
              {several ? (
                <>
                  <Button label="Message" name={`Message ${p.number}`} onPress={() => void message(contact, p.number)} {...small} />
                  <Button label="Call" name={`Call ${p.number}`} onPress={() => p.number && call(contact, p.number)} {...small} />
                </>
              ) : null}
            </Field>
          ) : null,
        )}
        {contact.emails.map((e) =>
          e.address ? (
            <Field key={e.id} label={formatLabel(e.label, 'Email')} value={e.address}>
              <LinkButton label="Email" name={`Email ${e.address}`} url={mailUrl(e.address)} {...small} />
            </Field>
          ) : null,
        )}
        {contact.addresses.map((a) => {
          const text = formatAddress(a);
          return text ? (
            <Field key={a.id} label={formatLabel(a.label, 'Address')} value={text}>
              <LinkButton label="Map" name={`Show ${formatLabel(a.label, 'address')} on a map`} url={mapUrl(text)} {...small} />
            </Field>
          ) : null;
        })}
        {born ? <Field label="Born" value={formatDate(born)} /> : null}
        {contact.extraNames.map((n) => (n.name ? <Field key={n.id} label={formatLabel(n.label, 'Nickname')} value={n.name} /> : null))}
        {contact.relations.map((r) => (r.name ? <Field key={r.id} label={formatLabel(r.label, 'Related person')} value={r.name} /> : null))}
        {contact.urlAddresses.map((u) => {
          if (!u.url) return null;
          const url = webUrl(u.url);
          return (
            <Field key={u.id} label={formatLabel(u.label, 'Website')} value={u.url}>
              {url ? <LinkButton label="Open" name={`Open ${u.url}`} url={url} {...small} /> : null}
            </Field>
          );
        })}
      </View>
    </>
  );
}

/** A made-up year, such as 1604, gives no age and shouldn't be shown as a birth year. */
const milestoneKnown = (occasions: readonly Occasion[]) => occasions.some((o) => o.kind === 'birthday' && o.years !== undefined);

export default function ContactScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { state: contactsState, revision, reload } = useContacts();
  const [loaded, setLoaded] = useState<Awaited<ReturnType<typeof loadDetail>> | undefined>();

  // Shown at once, then replaced by what Android says when the contact is read again.
  const [tapped, setTapped] = useState<boolean>();
  useEffect(() => setTapped(undefined), [loaded]);
  const starred = tapped ?? loaded?.contact.isFavourite ?? false;
  const star = async () => {
    setTapped(!starred);
    const result = await starContact(id, !starred).catch(() => undefined);
    if (result?.ok) return void reload();
    setTapped(undefined);
    ToastAndroid.show(result?.reason === 'denied' || result?.reason === 'never' ? 'Kinship needs your OK to change contacts' : "Couldn't save that", ToastAndroid.SHORT);
  };

  useEffect(() => {
    let current = true;
    loadDetail(id).then(
      (c) => current && setLoaded(c),
      () => current && setLoaded(null),
    );
    return () => {
      current = false;
    };
  }, [id, revision]);

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header>
        <View style={{ flex: 1 }} />
        {loaded ? (
          <Pressable accessibilityRole="switch" accessibilityState={{ checked: starred }} accessibilityLabel="Favorite" onPress={() => void star()} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="star" color={starred ? t.star : t.text} filled={starred} />
          </Pressable>
        ) : null}
        {loaded ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Edit ${loaded.contact.displayName}`} onPress={() => router.push({ pathname: '/edit/[id]', params: { id } })} style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="edit" color={t.text} />
          </Pressable>
        ) : null}
      </Header>
      {loaded === undefined ? (
        <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contact" />
      ) : loaded === null ? (
        <Message title="Couldn't open this contact" body="It may have been deleted or merged with another contact." />
      ) : (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 4, paddingBottom: insets.bottom + 24 }}>
            <Details {...loaded} />
            {loaded.stored ? <MergedFrom stored={loaded.stored} /> : null}
            {loaded.stored && contactsState.status === 'ready' && contactsState.index.length > 1 ? (
              <Button
                label="Merge with another contact"
                color={t.accent}
                background="transparent"
                style={{ alignSelf: 'flex-start', paddingHorizontal: 4, marginTop: 8 }}
                onPress={() => router.push({ pathname: '/merge-pick', params: { with: id } })}
              />
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}
