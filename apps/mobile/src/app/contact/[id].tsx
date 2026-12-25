import { useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, Text, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatAddress, formatDate, formatLabel, mailUrl, mapUrl, smsUrl, telUrl, webUrl } from '../../contacts/format';
import type { ContactDetail } from '../../contacts/model';
import { loadDetail } from '../../contacts/native';
import { useContacts } from '../../contacts/provider';
import { Avatar } from '../../ui/avatar';
import { Message } from '../../ui/message';
import { useTheme } from '../../ui/theme';

async function openUrl(url: string) {
  try {
    await Linking.openURL(url);
  } catch {
    ToastAndroid.show('No app on this phone can open that', ToastAndroid.SHORT);
  }
}

function Action({ label, name, url }: { label: string; name: string; url: string }) {
  const t = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      onPress={() => void openUrl(url)}
      android_ripple={{ color: t.line }}
      style={{ backgroundColor: t.surface, borderRadius: 12, minHeight: 48, paddingHorizontal: 16, justifyContent: 'center' }}
    >
      <Text style={{ color: t.accent, fontSize: 15, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function Field({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderTopWidth: 1, borderTopColor: t.line }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.muted, fontSize: 14 }}>{label}</Text>
        <Text selectable style={{ color: t.text, fontSize: 17, lineHeight: 24 }}>{value}</Text>
      </View>
      {children}
    </View>
  );
}

export default function ContactScreen() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { revision } = useContacts();
  const [contact, setContact] = useState<ContactDetail | null | undefined>();

  useEffect(() => {
    let current = true;
    loadDetail(id).then(
      (c) => current && setContact(c),
      () => current && setContact(null),
    );
    return () => {
      current = false;
    };
  }, [id, revision]);

  if (contact === undefined) return <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading contact" />;
  if (contact === null) return <Message title="Couldn't open this contact" body="It may have been deleted or merged with another contact." />;

  const work = [contact.jobTitle, contact.department, contact.company].filter(Boolean).join(', ');
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24 }}>
      <View style={{ alignItems: 'center', gap: 8, paddingBottom: 24 }}>
        <Avatar name={contact.displayName} uri={contact.image ?? contact.thumbnail} size={112} />
        <Text accessibilityRole="header" style={{ color: t.text, fontSize: 26, fontWeight: '600', textAlign: 'center' }}>{contact.displayName}</Text>
        {work && work !== contact.displayName ? <Text style={{ color: t.muted, fontSize: 16, textAlign: 'center' }}>{work}</Text> : null}
      </View>
      {contact.phones.map((p) =>
        p.number ? (
          <Field key={p.id} label={formatLabel(p.label, 'Phone')} value={p.number}>
            <Action label="Message" name={`Message ${p.number}`} url={smsUrl(p.number)} />
            <Action label="Call" name={`Call ${p.number}`} url={telUrl(p.number)} />
          </Field>
        ) : null,
      )}
      {contact.emails.map((e) =>
        e.address ? (
          <Field key={e.id} label={formatLabel(e.label, 'Email')} value={e.address}>
            <Action label="Email" name={`Email ${e.address}`} url={mailUrl(e.address)} />
          </Field>
        ) : null,
      )}
      {contact.addresses.map((a) => {
        const text = formatAddress(a);
        return text ? (
          <Field key={a.id} label={formatLabel(a.label, 'Address')} value={text}>
            <Action label="Map" name={`Show ${formatLabel(a.label, 'address')} on a map`} url={mapUrl(text)} />
          </Field>
        ) : null;
      })}
      {contact.dates.map((d) => (d.date ? <Field key={d.id} label={formatLabel(d.label, 'Date')} value={formatDate(d.date)} /> : null))}
      {contact.extraNames.map((n) => (n.name ? <Field key={n.id} label={formatLabel(n.label, 'Nickname')} value={n.name} /> : null))}
      {contact.relations.map((r) => (r.name ? <Field key={r.id} label={formatLabel(r.label, 'Related person')} value={r.name} /> : null))}
      {contact.urlAddresses.map((u) => {
        if (!u.url) return null;
        const url = webUrl(u.url);
        return (
          <Field key={u.id} label={formatLabel(u.label, 'Website')} value={u.url}>
            {url ? <Action label="Open" name={`Open ${u.url}`} url={url} /> : null}
          </Field>
        );
      })}
      {contact.note ? <Field label="Note" value={contact.note} /> : null}
    </ScrollView>
  );
}
