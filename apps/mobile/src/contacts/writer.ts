import { requireNativeModule } from 'expo';
import { z } from 'zod';
import { type Plan, wasSaved } from './form';
import { askToWrite } from './permission';
import { type Edit, homeForNew, type StoreAccount, StoreAccounts, StoredContact } from './stored';

/**
 * The only file that changes the phone's contacts, through our own module in
 * `modules/contact-store`. Each save is all or nothing.
 */
interface NativeStore {
  // JSON text in and out.
  read(contactId: string): Promise<unknown>;
  save(contactId: string, plan: string): Promise<unknown>;
  create(plan: string): Promise<unknown>;
  accounts(): Promise<unknown>;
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

async function saving(edits: readonly Edit[], work: () => Promise<unknown>): Promise<SaveResult> {
  const answer = await askToWrite();
  if (answer !== 'granted') return { ok: false, reason: answer };
  let id: string;
  try {
    id = Id.parse(await work());
  } catch (err) {
    const code = Coded.safeParse(err).data?.code;
    console.warn('could not save a contact', code ?? 'unknown'); // no message: it could quote the contact
    return { ok: false, reason: code === 'ERR_CHANGED' ? 'changed' : code === 'ERR_NOT_EDITABLE' ? 'not-editable' : 'failed' };
  }
  const after = await readStored(id).catch(() => null);
  return { ok: true, id, exact: after !== null && wasSaved(edits, after) };
}

export const saveContact = (id: string, plan: Plan): Promise<SaveResult> => saving(plan.edits, () => native.save(id, JSON.stringify(plan)));

export const createContact = (home: StoreAccount | null, rows: Edit[]): Promise<SaveResult> =>
  saving(rows, () => native.create(JSON.stringify({ account: home?.type && home.name ? { type: home.type, name: home.name } : null, rows })));
