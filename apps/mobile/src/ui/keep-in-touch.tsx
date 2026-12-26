import type { Ring } from '@kinship/dunbar';
import { useState } from 'react';
import { TextInput, ToastAndroid, View } from 'react-native';
import { describePlant, plantOf } from '../garden/plant';
import { describeWhen, effectiveRhythm, isSameDay, ringMembers } from '../journal/journal';
import type { Reachable } from '../journal/match';
import { useJournal } from '../journal/provider';
import { CHOOSABLE_RINGS, describeRhythm, interactions, LOGGABLE, RHYTHMS, RING_LABELS, RING_RHYTHMS } from '../journal/setup';
import { Button } from './button';
import { PlantPicture } from './plant';
import { Text } from './text';
import { useTheme } from './theme';

const NEXT_MAX = 500;

/** When you last talked, what to ask next time, and which ring this person is in. */
export function KeepInTouch({ contact }: { contact: Reachable }) {
  const t = useTheme();
  const { state, logTalk, removeTalk, setRing, setRhythm, setEvergreen, setNext } = useJournal();
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<string>();
  const [fullRing, setFullRing] = useState<Ring>();
  const [editingRhythm, setEditingRhythm] = useState(false);

  if (state.status === 'loading') return null;
  if (state.status === 'error') {
    return <Text style={{ color: t.muted, fontSize: 15, marginTop: 16 }}>Kinship can't open your rings and notes. Open Backup on the home screen to see why.</Text>;
  }

  const save = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
      return true;
    } catch {
      ToastAndroid.show("Couldn't save that", ToastAndroid.SHORT);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const person = state.journal.people.get(contact.id);
  const ring = person?.ring ?? 'dormant';
  const last = person?.talks[0];
  const now = Date.now();
  const plant = person ? plantOf(person, now) : undefined;
  const rhythm = person ? effectiveRhythm(person) : undefined;
  const mainGround = person?.grounds[0];
  // Being outside the rings is normal, so it's only offered as a way out of one. People
  // moved out of a full ring can be in one that isn't offered, which still has to show.
  const rings: Ring[] = ring === 'dormant' ? [...CHOOSABLE_RINGS] : [...(CHOOSABLE_RINGS.includes(ring) ? [] : [ring]), ...CHOOSABLE_RINGS, 'dormant'];

  const choose = (to: Ring, moveOut?: string) =>
    void save(async () => {
      const done = await setRing(contact, to, moveOut);
      setFullRing(done ? undefined : to);
      if (done && to === 'dormant') setEditingRhythm(false);
    });

  const rhythmSummary =
    rhythm?.kind === 'evergreen'
      ? "Never fades · Won't be suggested"
      : rhythm?.kind === 'person'
        ? `Usual gap: ${describeRhythm(rhythm.days)}`
        : rhythm?.kind === 'ground'
          ? `Usual gap: ${describeRhythm(rhythm.days)} (from ${rhythm.groundName})`
          : rhythm?.kind === 'ring'
            ? `Usual gap: ${describeRhythm(rhythm.days)} (from ${RING_LABELS[rhythm.ring]})`
            : undefined;

  const customOption =
    person?.rhythmDays !== undefined && !RHYTHMS.some((r) => r.days === person.rhythmDays)
      ? [{ days: person.rhythmDays, label: describeRhythm(person.rhythmDays) }]
      : [];
  const defaultLabel = mainGround?.rhythmDays !== undefined ? `Same as ${mainGround.name}` : `Same as ${RING_LABELS[ring]}`;
  const isDefault = person ? !person.evergreen && person.rhythmDays === undefined : true;
  const rhythmNote = person?.evergreen
    ? "Stays in bloom in your garden and won't be suggested."
    : person?.rhythmDays !== undefined
      ? 'Overrides their label and ring for this person.'
      : mainGround?.rhythmDays !== undefined
        ? `Using ${mainGround.name}'s rhythm (${describeRhythm(mainGround.rhythmDays).toLowerCase()}).`
        : ring !== 'dormant'
          ? `Using ${RING_LABELS[ring]}'s usual gap (${describeRhythm(RING_RHYTHMS[ring]).toLowerCase()}).`
          : undefined;

  const card = { borderRadius: 22, backgroundColor: t.surface, padding: 16, gap: 12 } as const;
  const chip = { color: t.text, background: t.background, disabled: busy, style: { flexGrow: 1, paddingHorizontal: 14 } };
  const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const;
  return (
    <View style={{ gap: 10, marginTop: 10 }}>
      {plant ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderRadius: 22, overflow: 'hidden', backgroundColor: t.garden.sky, paddingHorizontal: 18, paddingTop: 12 }}>
          <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 44, backgroundColor: t.garden.ground }} />
          <Text style={{ flex: 1, alignSelf: 'center', color: t.garden.name, fontSize: 18, lineHeight: 24, fontWeight: '600', paddingBottom: 44 }}>{describePlant(plant)}</Text>
          <View style={{ marginBottom: 12 }}>
            <PlantPicture plant={plant} height={150} />
          </View>
        </View>
      ) : null}
      <View style={card}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text accessibilityLiveRegion="polite" style={{ fontWeight: '600', lineHeight: 24 }}>
            {last ? `Last talked ${describeWhen(last.at, now)}` : 'Have you talked lately?'}
          </Text>
          {last && isSameDay(last.at, now) ? (
            <Button label={`Undo “${interactions.get(last.kind).label}”`} color={t.accent} background="transparent" disabled={busy} style={{ paddingHorizontal: 8 }} onPress={() => void save(() => removeTalk(last.tid))} />
          ) : null}
        </View>
        <View style={row}>
          {LOGGABLE.map((kind) => interactions.get(kind)).map(({ id: kind, label }) => (
            <Button key={kind} {...chip} label={label} name={`Log that you ${label.toLowerCase()} today`} onPress={() => void save(() => logTalk(contact, kind))} />
          ))}
        </View>
        {draft === undefined ? (
          <View style={{ gap: 4, alignItems: 'flex-start' }}>
            {person?.next ? <Text selectable style={{ lineHeight: 24 }}>Ask about: {person.next}</Text> : null}
            <Button
              label={person?.next ? 'Change' : 'Add something to ask next time'}
              name={person?.next ? 'Change what to ask next time' : undefined}
              color={t.accent}
              background="transparent"
              style={{ paddingHorizontal: 0 }}
              onPress={() => setDraft(person?.next ?? '')}
            />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <TextInput
              autoFocus
              multiline
              maxLength={NEXT_MAX}
              value={draft}
              onChangeText={setDraft}
              accessibilityLabel="What to ask next time"
              placeholder="What to ask next time"
              placeholderTextColor={t.muted}
              cursorColor={t.accent}
              style={{ fontFamily: 'Figtree', fontSize: 17, lineHeight: 24, color: t.text, backgroundColor: t.background, borderRadius: 16, padding: 14, minHeight: 56 }}
            />
            <View style={row}>
              <Button label="Save" color={t.onAccent} background={t.accent} disabled={busy} onPress={() => void save(() => setNext(contact, draft)).then((ok) => ok && setDraft(undefined))} />
              <Button label="Cancel" color={t.muted} background="transparent" onPress={() => setDraft(undefined)} />
            </View>
          </View>
        )}
      </View>

      <View style={card}>
        <Text style={{ fontWeight: '600' }}>How close are you?</Text>
        <View accessibilityRole="radiogroup" style={row}>
          {rings.map((r) => (
            <Button
              key={r}
              {...chip}
              label={RING_LABELS[r]}
              selected={r === ring}
              {...(r === ring ? { color: t.onAccent, background: t.accent } : {})}
              onPress={() => (r === ring ? setFullRing(undefined) : choose(r))}
            />
          ))}
        </View>
        {fullRing ? (
          <View style={{ gap: 4 }}>
            <Text accessibilityLiveRegion="polite" style={{ lineHeight: 24 }}>
              {RING_LABELS[fullRing]} is full. Who should move out a ring to make room?
            </Text>
            {ringMembers(state.journal, state.people, fullRing).map((m) => (
              <Button key={m.id} label={m.name} name={`Move ${m.name} out`} color={t.accent} background="transparent" disabled={busy} style={{ justifyContent: 'flex-start', paddingHorizontal: 0 }} onPress={() => choose(fullRing, m.id)} />
            ))}
            <Button label="Cancel" color={t.muted} background="transparent" style={{ justifyContent: 'flex-start', paddingHorizontal: 0 }} onPress={() => setFullRing(undefined)} />
          </View>
        ) : null}
        {ring === 'dormant' ? (
          <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>Kinship only suggests people you've put in a ring.</Text>
        ) : person && rhythm && rhythmSummary ? (
          <View style={{ borderTopWidth: 1, borderTopColor: t.line, paddingTop: 12, gap: 10 }}>
            {!editingRhythm ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21, flexShrink: 1 }}>{rhythmSummary}</Text>
                <Button label="Change" name="Change how often is normal" color={t.accent} background="transparent" disabled={busy} style={{ paddingHorizontal: 8 }} onPress={() => setEditingRhythm(true)} />
              </View>
            ) : (
              <>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={{ fontWeight: '600' }}>How often is normal?</Text>
                  <Button label="Done" color={t.accent} background="transparent" style={{ paddingHorizontal: 8 }} onPress={() => setEditingRhythm(false)} />
                </View>
                <View accessibilityRole="radiogroup" style={row}>
                  <Button
                    {...chip}
                    label={defaultLabel}
                    selected={isDefault}
                    {...(isDefault ? { color: t.onAccent, background: t.accent } : {})}
                    onPress={() => void save(() => setRhythm(contact, null))}
                  />
                  {[...RHYTHMS, ...customOption].map((r) => {
                    const selected = !person.evergreen && person.rhythmDays === r.days;
                    return (
                      <Button
                        key={r.days}
                        {...chip}
                        label={r.label}
                        selected={selected}
                        {...(selected ? { color: t.onAccent, background: t.accent } : {})}
                        onPress={() => void save(() => setRhythm(contact, r.days))}
                      />
                    );
                  })}
                  <Button
                    {...chip}
                    label="Never fades"
                    selected={person.evergreen}
                    {...(person.evergreen ? { color: t.onAccent, background: t.accent } : {})}
                    onPress={() => void save(() => setEvergreen(contact, true))}
                  />
                </View>
                {rhythmNote ? <Text style={{ color: t.muted, fontSize: 15, lineHeight: 21 }}>{rhythmNote}</Text> : null}
              </>
            )}
          </View>
        ) : null}
      </View>
    </View>
  );
}
