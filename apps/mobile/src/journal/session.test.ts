import { randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { parseSummaries } from '../contacts/model';
import { type BackupFiles, backupActions } from './backup-actions';
import { groundActions } from './ground-actions';
import { buildJournal } from './journal';
import { mergeActions } from './merge-actions';
import { peopleActions } from './people-actions';
import { JournalSession } from './session';
import { settingActions } from './setting-actions';
import type { Db, JournalData } from './store';

function nodeDb(): Db {
  const db = new DatabaseSync(':memory:');
  return {
    exec: async (sql) => db.exec(sql),
    run: async (sql, params) => void db.prepare(sql).run(...params),
    all: async (sql, params = []) => db.prepare(sql).all(...params),
  };
}
const contactsOf = (...rows: [id: string, name: string, number: string][]) =>
  parseSummaries(rows.map(([id, fullName, number]) => ({ id, fullName, phones: [{ id: 'p', label: 'mobile', number }], emails: [] }))).contacts;
const CONTACTS = contactsOf(['1', 'Nora W', '4145550101'], ['2', 'Jun P', '4145550102'], ['3', 'Ana', '4145550103'], ['4', 'Bo', '4145550104'], ['5', 'Cy', '4145550105'], ['6', 'Di', '4145550106']);

const noFiles: BackupFiles = { share: async () => {}, save: async () => false, read: async () => ({ ok: false, reason: 'cancelled' }) };
const newSession = () => {
  const session = new JournalSession({ bytes: (n) => new Uint8Array(randomBytes(n)), uuid: randomUUID });
  session.contacts = CONTACTS;
  return session;
};
const actionsOf = (session: JournalSession, files = noFiles) => ({ ...peopleActions(session), ...groundActions(session), ...mergeActions(session), ...settingActions(session), ...backupActions(session, files) });
async function opened(db = nodeDb(), files = noFiles) {
  const session = newSession();
  await session.open(db);
  return { db, session, act: actionsOf(session, files) };
}
const saved = (session: JournalSession) => {
  const now = session.snapshot();
  if (!now) throw new Error('not open');
  return now;
};
const personOn = (session: JournalSession, contactId: string) => {
  const { people, events, grounds } = saved(session);
  return buildJournal(people, events, session.contacts, Date.now(), grounds).people.get(contactId);
};
const contact = (i: number) => {
  const c = CONTACTS[i];
  if (!c) throw new Error('no such contact');
  return c;
};
const nora = contact(0);
const jun = contact(1);

describe('JournalSession', () => {
  it('refuses changes until it is open, then keeps working', async () => {
    const session = newSession();
    const act = actionsOf(session);
    await expect(act.logTalk(nora, 'call')).rejects.toThrow('not open');
    await session.open(nodeDb());
    await act.logTalk(nora, 'call');
    expect(personOn(session, nora.id)?.talks).toHaveLength(1);
  });

  it('plans each change on the one before, so a person is only made once', async () => {
    const { db, session, act } = await opened();
    await Promise.all([act.logTalk(nora, 'call'), act.setNext(nora, ' Swim lessons '), act.setRing(nora, 'support')]);
    expect(saved(session).people).toHaveLength(1);
    expect(personOn(session, nora.id)).toMatchObject({ ring: 'support', next: 'Swim lessons' });

    const again = await opened(db);
    expect(personOn(again.session, nora.id)).toMatchObject({ ring: 'support', next: 'Swim lessons' });
    expect(saved(again.session)).toMatchObject({ deviceId: saved(session).deviceId, recoveryCode: saved(session).recoveryCode, welcomed: true });
  });

  it('keeps going after a change fails', async () => {
    const { session, act } = await opened(nodeDb(), { ...noFiles, share: () => Promise.reject(new Error('no app')) });
    const failed = act.backUp('app');
    const next = act.logTalk(nora, 'call');
    await expect(failed).rejects.toThrow('no app');
    await next;
    expect(saved(session).lastBackupAt).toBeUndefined();
    expect(saved(session).events.length).toBeGreaterThan(0);
  });

  it('publishes a new snapshot for each change, and none when nothing changed', async () => {
    const { session, act } = await opened();
    let told = 0;
    const stop = session.subscribe(() => void told++);
    await act.markAccountsSeen(['did:plc:a']);
    await act.markAccountsSeen(['did:plc:a']);
    expect(told).toBe(1);
    stop();
    await act.finishWelcome();
    expect(told).toBe(1);
  });

  it('refreshes details that changed on the phone', async () => {
    const { session, act } = await opened();
    await act.logTalk(nora, 'call');
    session.contacts = contactsOf(['1', 'Nora Smith', '4145550101']);
    await session.refreshDetails();
    expect(saved(session).people).toMatchObject([{ name: 'Nora Smith' }]);
  });
});

describe('actions', () => {
  it('refuses a full ring until someone moves out', async () => {
    const { session, act } = await opened();
    for (const c of CONTACTS.slice(0, 5)) expect(await act.setRing(c, 'support')).toBe(true);
    expect(await act.setRing(contact(5), 'support')).toBe(false);
    expect(personOn(session, '6')).toBeUndefined();
    expect(await act.setRing(contact(5), 'support', personOn(session, nora.id)?.id)).toBe(true);
    expect(personOn(session, nora.id)?.ring).not.toBe('support');
  });

  it('reuses a label with the same name, and pauses and removes it', async () => {
    const { session, act } = await opened();
    await act.addGround(nora, 'Rugby');
    await act.addGround(jun, ' rugby ');
    expect(saved(session).grounds).toHaveLength(1);
    const id = saved(session).grounds[0]?.id ?? '';
    const until = Date.now() + 1_000_000;
    await act.setBreak(id, until);
    expect(saved(session).grounds[0]?.breaks).toMatchObject([{ until }]);
    await act.setBreak(id, undefined);
    expect(saved(session).grounds[0]?.breaks).toHaveLength(1);
    expect(saved(session).grounds[0]?.breaks[0]?.until).toBeLessThan(until);
    await act.removeGround(id);
    expect(personOn(session, jun.id)?.grounds).toEqual([]);
  });

  it('moves people into a merged contact, and back when it is undone', async () => {
    const { session, act } = await opened();
    await act.setNext(nora, 'Ask about the move');
    await act.logTalk(jun, 'call');
    const id = await act.planMerge([{ contactId: '1', raws: ['r1'], nameRow: null }, { contactId: '2', raws: ['r2'], nameRow: null }]);
    await act.mergeDone(id, nora);
    expect(saved(session).people.map((p) => p.nativeId)).toEqual(['1', '1']);
    await act.mergeOver(id, [nora, jun]);
    expect(saved(session).people.map((p) => p.nativeId).sort()).toEqual(['1', '2']);
    expect(saved(session).merges).toEqual([]);
  });

  it('restores a backup and takes on its code on a new phone', async () => {
    const old = await opened();
    await old.act.logTalk(nora, 'call');
    const data: JournalData = saved(old.session);
    const code = saved(old.session).recoveryCode;

    const fresh = await opened(nodeDb(), { ...noFiles, read: async () => ({ ok: true, data }) });
    expect(await fresh.act.restore(code)).toEqual({ ok: true });
    expect(personOn(fresh.session, nora.id)?.talks).toHaveLength(1);
    expect(saved(fresh.session).recoveryCode).toBe(code);
    // The clock moved past the restored entries, so new ones still sort last.
    await fresh.act.logTalk(nora, 'call');
    const tids = saved(fresh.session).events.map((e) => e.tid);
    expect(tids).toEqual([...tids].sort());
  });
});
