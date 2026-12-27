import { DatabaseSync } from 'node:sqlite';
import type { VaultContact, VaultGround } from '@kinship/core';
import { DAY_MS, type DunbarEvent } from '@kinship/dunbar';
import { describe, expect, it } from 'vitest';
import { parseSummaries } from '../contacts/model';
import { backupDue } from './backup-due';
import { buildJournal, describeWhen, effectiveRhythm, personAfterMerge, type EventDraft, planEvergreen, planRhythm, planRing, planSnooze, planTalk, ringMembers } from './journal';
import { afterMerge, detailsOf, matchPeople, staleDetails } from './match';
import { interactions, LOGGABLE, picked, pickedAlgorithm } from './setup';
import { BackupContentSchema, type Db, JournalStore, toBackupContent } from './store';

const NOW = new Date(2027, 0, 5, 12).getTime(); // a Tuesday

const contact = (id: string, name: string, number?: string, email?: string) => ({
  id, fullName: name, phones: number ? [{ id: 'p', label: 'mobile', number }] : [], emails: email ? [{ id: 'e', label: 'home', address: email }] : [],
});
const contacts = (...rows: ReturnType<typeof contact>[]) => parseSummaries(rows).contacts;
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const person = (n: number, name: string, over: Partial<VaultContact> = {}): VaultContact => ({ id: uuid(n), name, phones: [], emails: [], createdAt: n, updatedAt: n, ...over });
const ground = (n: number, name: string, over: Partial<VaultGround> = {}): VaultGround => ({ id: uuid(n), name, flower: 'poppy', breaks: [], createdAt: n, updatedAt: n, ...over });

let seq = 0;
const stamp = (drafts: readonly EventDraft[]): DunbarEvent[] => drafts.map((d) => ({ ...d, tid: `3l${String(seq++).padStart(11, '0')}` }));

describe('matchPeople', () => {
  const nora = person(1, 'Nora Whitfield', { nativeId: '7', phones: ['+1 414-555-0142'] });
  const found = (p: VaultContact, ...rows: ReturnType<typeof contact>[]) => matchPeople([p], contacts(...rows)).contactOf.get(p.id)?.id;

  it.each<[string, ReturnType<typeof contact>[], string | undefined]>([
    ['by id, after a rename', [contact('7', 'Nora Smith', '4145550142')], '7'],
    ['by id, after a new number', [contact('7', 'Nora Whitfield', '9995550100')], '7'],
    ['on a new phone, by number', [contact('9', 'Nora Whitfield', '(414) 555-0142'), contact('7', 'Someone Else', '1')], '9'],
    ['on a new phone, after a rename', [contact('9', 'Nora Smith', '4145550142')], '9'],
    ['not someone else on the same number', [contact('9', 'Walt Whitfield', '4145550142')], undefined],
    ['not a namesake with other details', [contact('9', 'Nora Whitfield', '9995550100')], undefined],
    ['by name when there is nothing to compare', [contact('9', 'Nora Whitfield')], '9'],
    ['not when two fit', [contact('8', 'Nora Whitfield', '4145550142'), contact('9', 'Nora Whitfield', '4145550142')], undefined],
  ])('%s', (_, rows, expected) => expect(found(nora, ...rows)).toBe(expected));

  it('joins two people whose contacts were merged, and leaves their saved details alone', () => {
    const people = [person(1, 'Nora W', { nativeId: '7', phones: ['4145550142'] }), person(2, 'Nora W', { nativeId: '8', emails: ['n@x.example'] })];
    const m = matchPeople(people, contacts(contact('7', 'Nora W', '4145550142', 'N@x.example')));
    expect(m.canonical).toEqual(new Map([[uuid(1), uuid(1)], [uuid(2), uuid(1)]]));
    expect(staleDetails(people, m)).toEqual([]);
  });

  it('refreshes saved details that changed', () => {
    const m = matchPeople([nora], contacts(contact('7', 'Nora Smith', '4145550142')));
    expect(staleDetails([nora], m)).toMatchObject([{ id: nora.id, name: 'Nora Smith', phones: ['4145550142'] }]);
    const fresh = staleDetails([nora], m);
    expect(staleDetails(fresh, matchPeople(fresh, contacts(contact('7', 'Nora Smith', '4145550142'))))).toEqual([]);
  });
});

describe('journal', () => {
  const list = contacts(contact('7', 'Nora W', '4145550142'), contact('8', 'Jun P', '4145550143'));
  const people = [person(1, 'Nora W', { nativeId: '7', phones: ['4145550142'], next: 'Swim lessons' }), person(2, 'Jun P', { nativeId: '8', phones: ['4145550143'] })];

  it('never suggests someone you only logged a talk with', () => {
    const events = stamp(planTalk(new Map(), uuid(1), 'call', NOW - 900 * DAY_MS, NOW - 900 * DAY_MS));
    const j = buildJournal(people, events, list, NOW);
    expect(j.people.get('7')).toMatchObject({ ring: 'dormant', next: 'Swim lessons', lastTalkedAt: NOW - 900 * DAY_MS });
    expect(j.suggestions).toEqual([]);
  });

  it('suggests someone in a ring once it has been too long, until you say not now', () => {
    const at = NOW - 10 * DAY_MS;
    const plan = planRing(new Map(), uuid(1), 'support', at);
    const events = stamp(plan.ok ? plan.events : []);
    expect(buildJournal(people, events, list, at).suggestions).toEqual([]);
    expect(buildJournal(people, events, list, NOW).suggestions.map((s) => s.person.contact.id)).toEqual(['7']);
    const later = [...events, ...stamp(planSnooze(uuid(1), NOW))];
    expect(buildJournal(people, later, list, NOW + DAY_MS).suggestions).toEqual([]);
    expect(buildJournal(people, later, list, NOW + 8 * DAY_MS).suggestions).toHaveLength(1);
    // Not in the phone's contacts, so there's nobody to suggest.
    expect(buildJournal(people, events, [], NOW)).toMatchObject({ suggestions: [], matches: { missing: [{ id: uuid(1) }, { id: uuid(2) }] } });
  });

  it('takes the rhythm from the main label, and ignores one that is gone', () => {
    const plan = planRing(new Map(), uuid(1), 'support', NOW - 10 * DAY_MS);
    const events = stamp(plan.ok ? plan.events : []);
    const suggested = (ids: string[]) =>
      buildJournal([person(1, 'Nora W', { nativeId: '7', grounds: ids })], events, list, NOW, [ground(1, 'Rugby'), ground(2, 'College', { rhythmDays: 180 })]).suggestions.length;
    expect(suggested([uuid(1), uuid(2)])).toBe(1);
    expect(suggested([uuid(2), uuid(1)])).toBe(0);
    expect(suggested([uuid(9), uuid(2)])).toBe(0);
  });

  it('names everyone in a ring, even people no longer in the contacts', () => {
    const events = stamp([1, 2].map((n) => ({ type: 'tier_set', ring: 'support', contactId: uuid(n), at: NOW })));
    const j = buildJournal(people, events, list.filter((c) => c.id === '7'), NOW);
    expect(ringMembers(j, people, 'support')).toEqual([{ id: uuid(2), name: 'Jun P' }, { id: uuid(1), name: 'Nora W' }]);
  });

  it('keeps the newest note and account when contacts are merged', () => {
    const account = { did: 'did:plc:a', handle: 'nora.example' };
    const two = [person(1, 'Nora W', { nativeId: '7', next: 'Old', account }), person(3, 'Nora W', { nativeId: '7', next: 'New' })];
    expect(buildJournal(two, [], list, NOW).people.get('7')).toMatchObject({ next: 'New', account });
  });

  it('keeps a full ring full, moving the person you name outward', () => {
    const rels = buildJournal([], stamp([1, 2, 3, 4, 5].map((n) => ({ type: 'tier_set', ring: 'support', contactId: uuid(n), at: NOW }))), [], NOW).relationships;
    expect(planRing(rels, uuid(6), 'support', NOW)).toEqual({ ok: false, reason: 'full' });
    expect(planRing(rels, uuid(6), 'support', NOW, uuid(3))).toMatchObject({ ok: true, events: [{ contactId: uuid(3), ring: 'sympathy' }, { contactId: uuid(6), ring: 'support' }] });
  });

  it.each([[0, 'today'], [1, 'yesterday'], [2, 'on Sunday'], [12, '12 days ago'], [50, 'in November'], [700, 'in February 2025']])('%i days', (days, text) => {
    expect(describeWhen(NOW - days * DAY_MS, NOW, 'en-US')).toBe(text);
  });
});

describe('rhythm and evergreen', () => {
  const list = contacts(contact('7', 'Nora W', '4145550142'), contact('8', 'Nora Alt', '4145550143'));
  const people = [person(1, 'Nora W', { nativeId: '7', phones: ['4145550142'], grounds: [uuid(1)] })];
  const rug = ground(1, 'Rugby', { rhythmDays: 14 });
  const at = NOW - 10 * DAY_MS;
  const ringPlan = planRing(new Map(), uuid(1), 'support', at);
  const inRing = stamp(ringPlan.ok ? ringPlan.events : []);

  it('plans half_life_set, overrides label and ring rhythm, and no-ops when unchanged', () => {
    expect(planRhythm(new Map(), uuid(9), null, NOW)).toEqual([]);
    const rels = buildJournal(people, inRing, list, NOW, [rug]).relationships;
    expect(planRhythm(rels, uuid(1), null, NOW)).toEqual([]);
    expect(buildJournal(people, inRing, list, NOW, [rug]).suggestions).toEqual([]);

    const shorter = stamp(planRhythm(rels, uuid(1), 7, NOW));
    expect(shorter).toMatchObject([{ type: 'half_life_set', days: 7, contactId: uuid(1) }]);
    const j = buildJournal(people, [...inRing, ...shorter], list, NOW, [rug]);
    expect(j.people.get('7')?.rhythmDays).toBe(7);
    expect(j.suggestions.map((s) => s.person.contact.id)).toEqual(['7']);
    expect(planRhythm(j.relationships, uuid(1), 7, NOW)).toEqual([]);

    const reset = stamp(planRhythm(j.relationships, uuid(1), null, NOW));
    expect(reset).toMatchObject([{ type: 'half_life_set', days: null, contactId: uuid(1) }]);
    const back = buildJournal(people, [...inRing, ...shorter, ...reset], list, NOW, [rug]);
    expect(back.people.get('7')?.rhythmDays).toBeUndefined();
    expect(back.suggestions).toEqual([]);
  });

  it('plans evergreen_set, keeps people unsuggested, and clears evergreen when choosing a rhythm or default', () => {
    expect(planEvergreen(new Map(), uuid(9), false, NOW)).toEqual([]);
    const rels = buildJournal(people, inRing, list, NOW).relationships;
    const setEv = stamp(planEvergreen(rels, uuid(1), true, NOW));
    expect(setEv).toMatchObject([{ type: 'evergreen_set', evergreen: true, contactId: uuid(1) }]);
    const j = buildJournal(people, [...inRing, ...setEv], list, NOW + 900 * DAY_MS);
    expect(j.people.get('7')).toMatchObject({ evergreen: true, score: { score: 100, drifting: false, resting: false } });
    expect(j.suggestions).toEqual([]);
    expect(planEvergreen(j.relationships, uuid(1), true, NOW)).toEqual([]);

    const backToDefault = stamp(planRhythm(j.relationships, uuid(1), null, NOW));
    expect(backToDefault).toMatchObject([{ type: 'evergreen_set', evergreen: false, contactId: uuid(1) }]);
    const afterDefault = buildJournal(people, [...inRing, ...setEv, ...backToDefault], list, NOW);
    expect(afterDefault.people.get('7')?.evergreen).toBe(false);

    const withCustom = stamp(planRhythm(j.relationships, uuid(1), 30, NOW));
    expect(withCustom).toMatchObject([
      { type: 'evergreen_set', evergreen: false, contactId: uuid(1) },
      { type: 'half_life_set', days: 30, contactId: uuid(1) },
    ]);
  });

  it('computes effectiveRhythm with precedence evergreen > person > ground > ring', () => {
    expect(effectiveRhythm({ ring: 'dormant', evergreen: false, rhythmDays: 14, grounds: [rug] })).toBeUndefined();
    expect(effectiveRhythm({ ring: 'support', evergreen: true, rhythmDays: 14, grounds: [rug] })).toEqual({ kind: 'evergreen' });
    expect(effectiveRhythm({ ring: 'support', evergreen: false, rhythmDays: 30, grounds: [rug] })).toEqual({ kind: 'person', days: 30 });
    expect(effectiveRhythm({ ring: 'support', evergreen: false, rhythmDays: undefined, grounds: [rug] })).toEqual({ kind: 'ground', days: 14, groundName: 'Rugby' });
    expect(effectiveRhythm({ ring: 'support', evergreen: false, rhythmDays: undefined, grounds: [] })).toEqual({ kind: 'ring', days: 7, ring: 'support' });
  });

  it('preserves evergreen and rhythmDays in personAfterMerge', () => {
    const both = contacts({ ...contact('7', 'Nora W'), phones: [{ id: 'p', label: 'mobile', number: '4145550142' }, { id: 'q', label: 'mobile', number: '4145550143' }] });
    const [merged] = both;
    if (!merged) throw new Error('unreachable');
    const two = [person(1, 'Nora W', { nativeId: '7', phones: ['4145550142'] }), person(2, 'Nora Alt', { nativeId: '8', phones: ['4145550143'] })];
    const events = [
      ...inRing,
      ...stamp(planRhythm(buildJournal(two, inRing, list, NOW).relationships, uuid(1), 60, NOW)),
      ...stamp(planEvergreen(buildJournal(two, inRing, list, NOW).relationships, uuid(2), true, NOW)),
    ];
    expect(personAfterMerge({ people: two, events, grounds: [] }, list, ['7', '8'], merged, NOW)).toMatchObject({ ring: 'support', rhythmDays: 60, evergreen: true });
  });
});

describe('setup', () => {
  it('names only things that exist', () => {
    expect(picked.problem).toBeUndefined();
    expect(pickedAlgorithm.problem).toBeUndefined();
    const known = interactions.list().map((t) => t.id);
    expect(LOGGABLE.filter((k) => !known.includes(k))).toEqual([]);
  });
});

describe('JournalStore', () => {
  function nodeDb(): Db {
    const db = new DatabaseSync(':memory:');
    return {
      exec: async (sql) => db.exec(sql),
      run: async (sql, params) => void db.prepare(sql).run(...params),
      all: async (sql) => db.prepare(sql).all(),
    };
  }
  const talk = (tid: string): DunbarEvent => ({ tid, type: 'interaction', kind: 'call', contactId: uuid(1), at: NOW });

  it('saves, updates and reopens', async () => {
    const db = nodeDb();
    const store = await JournalStore.open(db);
    await Promise.all([store.save([person(1, 'Nora')], [talk('a')]), store.save([person(1, 'Nora W', { updatedAt: 9 })], [talk('b')])]);
    const again = await JournalStore.open(db);
    expect(await again.load()).toMatchObject({ people: [{ name: 'Nora W' }], events: [{ tid: 'a' }, { tid: 'b' }], unreadable: 0 });
  });

  it('saves all of a change or none of it', async () => {
    const store = await JournalStore.open(nodeDb());
    await store.save([], [talk('a')]);
    await expect(store.save([person(1, 'Nora')], [talk('b'), talk('a')])).rejects.toThrow();
    expect(await store.load()).toMatchObject({ people: [], events: [{ tid: 'a' }] });
    await store.save([], [talk('c')]); // and still works afterwards
  });

  it('merges a backup without undoing newer changes or removals', async () => {
    const store = await JournalStore.open(nodeDb());
    await store.save([person(1, 'New', { updatedAt: 9 })], [talk('a'), talk('b')]);
    await store.removeEvent('a');
    await store.merge({ people: [person(1, 'Old', { updatedAt: 5 }), person(2, 'Jun')], grounds: [], events: [talk('a'), talk('b'), talk('c')], otherEvents: [] });
    const data = await store.load();
    expect(data.people.map((p) => p.name).sort()).toEqual(['Jun', 'New']);
    expect(data.events.map((e) => e.tid)).toEqual(['b', 'c']);
  });

  it("keeps labels, and doesn't bring a deleted one back from an older backup", async () => {
    const store = await JournalStore.open(nodeDb());
    await store.save([], [], [ground(1, 'Rugby'), ground(2, 'Family')]);
    await store.save([], [], [ground(2, 'My family', { updatedAt: 9 })]);
    await store.removeGround(uuid(1), 9);
    await store.merge({ people: [], events: [], otherEvents: [], grounds: [ground(1, 'Rugby'), ground(2, 'Family'), ground(3, 'Work')] });
    expect((await store.load()).grounds.map((g) => g.name)).toEqual(['My family', 'Work']);
  });

  it('opens a backup from before labels, and a journal from before them', async () => {
    expect(BackupContentSchema.parse({ people: [], events: [] }).grounds).toEqual([]);
    const db = nodeDb();
    await JournalStore.open(db);
    await db.exec('DROP TABLE ground; PRAGMA user_version = 1');
    expect(await (await JournalStore.open(db)).load()).toMatchObject({ grounds: [], unreadable: 0 });
  });

  it('counts a damaged row and keeps the rest', async () => {
    const db = nodeDb();
    const store = await JournalStore.open(db);
    await store.save([person(1, 'Nora')], [talk('a')]);
    await db.run("INSERT INTO event (tid, json) VALUES ('z', '{')", []);
    expect(await store.load()).toMatchObject({ events: [{ tid: 'a' }], unreadable: 1 });
  });

  it('keeps what a newer version saved, through a backup too', async () => {
    const newer = [{ ...talk('a'), kind: 'com.example.letter' }, { tid: 'b', type: 'gift', contactId: uuid(1), at: NOW, what: 'Tea' }];
    const backup = JSON.stringify({ people: [{ ...person(1, 'Nora'), pronouns: 'she' }], grounds: [{ ...ground(1, 'Rugby'), season: 'fall' }], events: newer });
    const store = await JournalStore.open(nodeDb());
    await store.merge(BackupContentSchema.parse(JSON.parse(backup)));
    const loaded = await store.load();
    expect(loaded).toMatchObject({ events: [{ kind: 'com.example.letter' }], otherEvents: [{ what: 'Tea' }], unreadable: 0 });
    expect(JSON.parse(JSON.stringify(toBackupContent(loaded)))).toEqual(JSON.parse(backup));
  });

  it('refuses a journal from a newer version', async () => {
    const db = nodeDb();
    await db.exec('PRAGMA user_version = 99');
    await expect(JournalStore.open(db)).rejects.toThrow('newer version');
  });

  it('remembers the last backup and the code', async () => {
    const store = await JournalStore.open(nodeDb());
    expect(await store.lastBackupAt()).toBeUndefined();
    await store.setLastBackupAt(NOW);
    expect(await store.lastBackupAt()).toBe(NOW);
    expect(await store.recoveryCode()).toBeUndefined();
    await store.setRecoveryCode('ABCD');
    expect(await store.dismissedAccounts()).toEqual([]);
    expect(await store.welcomed()).toBe(false);
    await store.setWelcomed();
    expect(await store.welcomed()).toBe(true);
    await store.setDismissedAccounts(['did:plc:a']);
    expect(await store.dismissedAccounts()).toEqual(['did:plc:a']);
    expect(await store.recoveryCode()).toBe('ABCD');
  });
});

describe('backupDue', () => {
  const data = (...at: number[]) => ({ people: at.map((t, i) => person(i + 1, 'Nora', { updatedAt: t })), grounds: [], events: [] });
  const ago = (days: number) => NOW - days * DAY_MS;
  it.each<[string, ReturnType<typeof data>, number | undefined, boolean]>([
    ['nothing saved', data(), undefined, false],
    ['new here', data(ago(3)), undefined, false],
    ['never backed up in weeks', data(ago(20), ago(1)), undefined, true],
    ['old backup and new changes', data(ago(1)), ago(15), true],
    ['old backup and nothing new', data(ago(90)), ago(60), false],
    ['recent backup', data(ago(1)), ago(5), false],
  ])('%s', (_, d, last, expected) => expect(backupDue(d, last, NOW)).toBe(expected));
});

describe('merging two contacts', () => {
  const before = contacts(contact('7', 'Sarah Bell', '4145550142'), contact('8', 'Sis', '4145550143'));
  const both = contacts({ ...contact('7', 'Sarah Bell'), phones: [{ id: 'p', label: 'mobile', number: '4145550142' }, { id: 'q', label: 'mobile', number: '4145550143' }] });
  const people = [person(1, 'Sarah Bell', { nativeId: '7', phones: ['4145550142'], next: 'The move' }), person(2, 'Sis', { nativeId: '8', phones: ['4145550143'], account: { did: 'did:plc:sis', handle: 'sis.example' } })];
  const inRing = planRing(new Map(), uuid(1), 'support', NOW - 9 * DAY_MS);
  const events = stamp([...(inRing.ok ? inRing.events : []), ...planTalk(new Map(), uuid(2), 'call', NOW - 2 * DAY_MS, NOW - 2 * DAY_MS)]);

  it('shows beforehand exactly what comes out', () => {
    const [merged] = both;
    if (!merged) throw new Error('unreachable');
    const shown = personAfterMerge({ people, events, grounds: [] }, before, ['7', '8'], merged, NOW);
    // Logging a first talk with "Sis" must not take Sarah out of her ring.
    expect(shown).toMatchObject({ ring: 'support', next: 'The move', lastTalkedAt: NOW - 2 * DAY_MS, account: { handle: 'sis.example' } });
    const after = people.map((p) => afterMerge(p, merged));
    expect(buildJournal(after, events, both, NOW).people.get('7')).toEqual(shown);
  });

  it('gives each their own records back after an undo, even with new ids', () => {
    const [merged] = both;
    if (!merged) throw new Error('unreachable');
    const apart = contacts(contact('21', 'Sarah Bell', '4145550142'), contact('22', 'Sis', '4145550143'));
    const after = people.map((p) => afterMerge(p, merged)).map((p, i) => ({ ...p, ...(apart[i] ? detailsOf(apart[i]) : {}) }));
    const j = buildJournal(after, events, apart, NOW);
    expect(j.people.get('21')).toMatchObject({ ring: 'support', next: 'The move', lastTalkedAt: undefined });
    expect(j.people.get('22')).toMatchObject({ ring: 'dormant', lastTalkedAt: NOW - 2 * DAY_MS });
  });

  it('still finds someone known only by name after they are merged under another', () => {
    const [merged] = both;
    if (!merged) throw new Error('unreachable');
    const sis = afterMerge(person(2, 'Sis', { nativeId: '8' }), merged);
    expect(matchPeople([sis], both).contactOf.get(sis.id)?.id).toBe('7');
  });

  it('keeps merges and answers in the encrypted store, out of backups', async () => {
    const db = new DatabaseSync(':memory:');
    const store = await JournalStore.open({
      exec: async (sql) => db.exec(sql),
      run: async (sql, params) => void db.prepare(sql).run(...params),
      all: async (sql) => db.prepare(sql).all(),
    });
    expect([await store.merges(), await store.notSame()]).toEqual([[], []]);
    const merge = { id: uuid(9), parts: [{ raws: ['1', '2'], nameRow: '10', people: [uuid(1)] }, { raws: ['3'], nameRow: null, people: [] }] };
    await store.setMerges([merge]);
    await store.setNotSame(['7|8']);
    expect([await store.merges(), await store.notSame()]).toEqual([[merge], ['7|8']]);
    expect(Object.keys(toBackupContent(await store.load())).sort()).toEqual(['events', 'grounds', 'people']);
  });

  it('stores install device_id validated as UUID and keeps it out of backups', async () => {
    const db = new DatabaseSync(':memory:');
    const store = await JournalStore.open({
      exec: async (sql) => db.exec(sql),
      run: async (sql, params) => void db.prepare(sql).run(...params),
      all: async (sql) => db.prepare(sql).all(),
    });
    expect(await store.deviceId()).toBeUndefined();
    const id = '6f1c3a52-6b1e-4a53-9a0e-0d5c5a2f7b11';
    await store.setDeviceId(id);
    expect(await store.deviceId()).toBe(id);
    await expect(store.setDeviceId('not-a-uuid')).rejects.toThrow();
    expect(Object.keys(toBackupContent(await store.load())).sort()).toEqual(['events', 'grounds', 'people']);
  });
});
