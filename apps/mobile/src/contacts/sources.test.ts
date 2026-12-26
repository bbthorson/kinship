import { describe, expect, it } from 'vitest';
import { accountKey, hiddenContacts } from './sources';
import { type AccountMembers, describeCopy } from './stored';

const home = { type: 'com.google', name: 'nora@whitfield.example' };
const work = { type: 'com.google', name: 'nora@work.example' };
const members: AccountMembers = [
  { ...home, contacts: ['1', '2'] },
  { ...work, contacts: ['2', '3', '4'] },
  { type: null, name: null, contacts: ['5'] },
];
const hidden = (accounts: { type: string | null; name: string | null }[], keep: string[] = []) => [...hiddenContacts(members, accounts.map(accountKey), new Set(keep))];

describe('hidden accounts', () => {
  it('hides nobody by default, or for an account that is gone', () => {
    expect(hidden([])).toEqual([]);
    expect(hidden([{ type: 'com.google', name: 'old@x.example' }])).toEqual([]);
  });

  it('keeps someone who is also in another account', () => expect(hidden([work])).toEqual(['3', '4']));

  it('keeps people in the rings', () => expect(hidden([work], ['4'])).toEqual(['3']));

  it('can hide contacts saved only on the phone', () => expect(hidden([{ type: null, name: null }])).toEqual(['5']));

  it.each([
    ['Google (nora@work.example)', 'com.google', 'nora@work.example'],
    ['nora@corp.example', 'com.exchange', 'nora@corp.example'],
    ['WhatsApp', 'com.whatsapp', 'WhatsApp'],
    ['This phone', null, null],
    ['This phone', 'vnd.sec.contact.phone', 'phone'],
  ])('calls a copy "%s"', (expected, accountType, accountName) => expect(describeCopy({ accountType, accountName })).toBe(expected));
});
