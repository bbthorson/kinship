import { requireNativeModule } from 'expo';
import { z } from 'zod';
import { type Plan, wasSaved } from './form';
import type { MergePart } from './merge';
import { askToWrite } from './permission';
import { AccountMembers, type Edit, homeForNew, type StoreAccount, StoreAccounts, StoredContact } from './stored';

/**
 * The only file that changes the phone's contacts, through our own module in
 * `modules/contact-store`. Each save is all or nothing.
 */
interface NativeStore {
  // JSON text in and out.
  read(contactId: string): Promise<unknown>;
  save(contactId: string, plan: string): Promise<unknown>;
  create(plan: string): Promise<unknown>;
  delete(contactId: string, plan: string): Promise<unknown>;
  star(contactId: string, starred: boolean): Promise<unknown>;
  join(plan: string): Promise<unknown>;
  separate(plan: string): Promise<unknown>;
  accounts(): Promise<unknown>;
  members(): Promise<unknown>;
  pickPhoto(): Promise<unknown>;
}
const native = requireNativeModule<NativeStore>('KinshipContactStore');

export type SaveResult =
  | { ok: true; id: string; /** False when Android holds something else than what was typed. */ exact: boolean }
  | { ok: false; reason: 'changed' | 'not-editable' | 'denied' | 'never' | 'failed' };

const Id = z.string().min(1);
const fromJson = (text: unknown): unknown => JSON.parse(z.string().parse(text));
const Coded = z.object({ code: z.string() });

export async function readStored(id: string): Promise<StoredContact | null> {
  const text = await native.read(id);
  return text === null || text === undefined ? null : StoredContact.parse(fromJson(text));
}

export async function whereNewOnesGo(): Promise<StoreAccount | null> {
  return homeForNew(StoreAccounts.parse(fromJson(await native.accounts())));
}

export const readMembers = async (): Promise<AccountMembers> => AccountMembers.parse(fromJson(await native.members()));

/** Opens Android's photo picker and stages the chosen image in cache, or returns null if canceled. */
export async function pickContactPhoto(): Promise<string | null> {
  const uri = await native.pickPhoto();
  return uri === null || uri === undefined ? null : Id.parse(uri);
}

type Failed = Extract<SaveResult, { ok: false }>;

async function changing(work: () => Promise<unknown>): Promise<{ ok: true; value: unknown } | Failed> {
  const answer = await askToWrite();
  if (answer !== 'granted') return { ok: false, reason: answer };
  try {
    return { ok: true, value: await work() };
  } catch (err) {
    const code = Coded.safeParse(err).data?.code;
    console.warn('could not save a contact', code ?? 'unknown'); // no message: it could quote the contact
    return { ok: false, reason: code === 'ERR_CHANGED' ? 'changed' : code === 'ERR_NOT_EDITABLE' ? 'not-editable' : 'failed' };
  }
}

async function saving(edits: readonly Edit[], work: () => Promise<unknown>): Promise<SaveResult> {
  const result = await changing(work);
  if (!result.ok) return result;
  const id = Id.parse(result.value);
  const after = await readStored(id).catch(() => null);
  return { ok: true, id, exact: after !== null && wasSaved(edits, after) };
}

export const saveContact = (id: string, plan: Plan): Promise<SaveResult> => saving(plan.edits, () => native.save(id, JSON.stringify(plan)));

export const createContact = (home: StoreAccount | null, rows: readonly Extract<Edit, { op: 'insert' | 'set-photo' }>[]): Promise<SaveResult> =>
  saving(rows, () => native.create(JSON.stringify({ account: home?.type && home.name ? { type: home.type, name: home.name } : null, rows })));

/** Deletes a contact from every account, if it's still what was shown. */
export async function deleteContact(id: string, shown: StoredContact): Promise<{ ok: true } | Failed> {
  const result = await changing(() => native.delete(id, JSON.stringify({ versions: Object.fromEntries(shown.raws.map((r) => [r.id, r.version])) })));
  return result.ok ? { ok: true } : result;
}

export async function starContact(id: string, starred: boolean): Promise<{ ok: true } | Failed> {
  const result = await changing(() => native.star(id, starred));
  return result.ok ? { ok: true } : result;
}

/** Shows contacts as one, under the name in `nameRow`. Each keeps its own entries, so it can be taken back. */
export async function mergeContacts(parts: readonly MergePart[], nameRow: string | null): Promise<{ ok: true; id: string } | Failed> {
  const result = await changing(() => native.join(JSON.stringify({ parts, nameRow })));
  return result.ok ? { ok: true, id: Id.parse(result.value) } : result;
}

/** Takes a merge back. Gives the contact each part is now, or null for one that's gone. */
export async function separateContacts(parts: readonly MergePart[]): Promise<{ ok: true; ids: (string | null)[] } | Failed> {
  const result = await changing(() => native.separate(JSON.stringify({ parts })));
  return result.ok ? { ok: true, ids: z.array(Id.nullable()).parse(fromJson(result.value)) } : result;
}
