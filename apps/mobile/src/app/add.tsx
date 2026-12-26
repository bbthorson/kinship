import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { type ContactForm, emptyForm, newEntry, planCreate } from '../contacts/form';
import { useContacts } from '../contacts/provider';
import { describeHome, type StoreAccount } from '../contacts/stored';
import { createContact, whereNewOnesGo } from '../contacts/writer';
import { ContactEditor } from '../ui/contact-editor';
import { ContactsGate } from '../ui/contacts-gate';

/** What was typed in search becomes the name, number or email. */
function startWith(typed: string): ContactForm {
  const form = emptyForm();
  const isEmail = typed.includes('@');
  const isNumber = !isEmail && /^[\d\s()+*#.-]*\d[\d\s()+*#.-]*$/.test(typed);
  const [first = '', ...rest] = isEmail || isNumber ? [] : typed.split(/\s+/);
  return {
    ...form,
    name: { ...form.name, first, last: rest.join(' ') },
    phones: [{ ...newEntry('phones'), fields: { value: isNumber ? typed : '' } }],
    emails: isEmail ? [{ ...newEntry('emails'), fields: { value: typed } }] : [],
  };
}

function Add({ typed }: { typed: string }) {
  const router = useRouter();
  const { reload } = useContacts();
  const [before] = useState(emptyForm);
  const [initial] = useState(() => startWith(typed));
  const [home, setHome] = useState<StoreAccount | null>();
  useEffect(() => {
    whereNewOnesGo().then(setHome, () => setHome(null)); // Android then chooses
  }, []);
  return (
    <ContactEditor
      title="Add a contact"
      before={before}
      initial={initial}
      photo={{ canRemove: false }}
      footnote={home === undefined ? undefined : `Saves to ${describeHome(home)}.`}
      isChanged={(f) => planCreate(f).length > 0}
      save={(f) => createContact(home ?? null, planCreate(f))}
      onSaved={(id) => {
        void reload();
        router.replace({ pathname: '/contact/[id]', params: { id } });
      }}
    />
  );
}

export default function AddScreen() {
  const { typed } = useLocalSearchParams<{ typed?: string }>();
  return <ContactsGate>{() => <Add typed={typed ?? ''} />}</ContactsGate>;
}
