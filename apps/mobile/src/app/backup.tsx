import { normalizeRecoveryCode } from '@kinship/core';
import { setStringAsync } from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Alert, KeyboardAvoidingView, ScrollView, TextInput, ToastAndroid, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeWhen } from '../journal/journal';
import { type RestoreResult, useJournal } from '../journal/provider';
import { Button } from '../ui/button';
import { Header } from '../ui/header';
import { Message } from '../ui/message';
import { Text } from '../ui/text';
import { useTheme } from '../ui/theme';

const RESTORE_MESSAGES: Record<Exclude<RestoreResult, { ok: true }>['reason'], string | undefined> = {
  cancelled: undefined,
  not_a_backup: "That file isn't a backup this version of Kinship can read.",
  wrong_code: "That code doesn't open this file. Check the code, and that it's the right file.",
};

type Step = 'code' | 'save' | 'restore';

function Section({ title, children }: { title: string; children: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ borderRadius: 24, backgroundColor: t.surface, padding: 18, gap: 12 }}>
      <Text accessibilityRole="header" style={{ fontSize: 19, fontWeight: '600' }}>{title}</Text>
      {children}
    </View>
  );
}

function Backup() {
  const t = useTheme();
  const router = useRouter();
  const { state, backUp, restore, startOver } = useJournal();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  const [result, setResult] = useState<{ step: Step; text: string }>();

  // Someone arriving from the welcome screen has nothing to back up yet.
  const restoring = useLocalSearchParams().only === 'restore';
  const body = { color: t.muted, fontSize: 16, lineHeight: 23 } as const;
  const run = async (step: Step, work: () => Promise<string | undefined>, failed: string) => {
    setBusy(true);
    setResult(undefined);
    try {
      const text = await work();
      if (text) setResult({ step, text });
    } catch {
      setResult({ step, text: failed });
    } finally {
      setBusy(false);
    }
  };

  const said = (step: Step) => (result?.step === step ? <Text accessibilityLiveRegion="polite" style={{ lineHeight: 24, fontWeight: '500' }}>{result.text}</Text> : null);

  if (state.status === 'loading') return <ActivityIndicator style={{ flex: 1 }} color={t.accent} accessibilityLabel="Loading" />;
  if (state.status === 'error') {
    return state.keyLost ? (
      <Message
        title="Kinship can't unlock your rings and notes"
        body="Android no longer has the key to them, so they can't be read. You can start over, then restore a backup file if you have one. Your contacts aren't affected."
        action={{
          label: 'Start over',
          onPress: () =>
            Alert.alert('Start over?', 'This deletes the rings and notes on this phone that can no longer be read.', [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Start over', style: 'destructive', onPress: () => void startOver().catch(() => ToastAndroid.show("Couldn't start over", ToastAndroid.SHORT)) },
            ]),
        }}
      />
    ) : (
      <Message title="Kinship can't open your rings and notes" body="Close Kinship and open it again. If that doesn't help, don't uninstall it: that would delete them. Your contacts aren't affected." />
    );
  }

  const main = { color: t.onAccent, background: t.accent, disabled: busy };
  const other = { color: t.text, background: t.background, disabled: busy };
  const ready = normalizeRecoveryCode(code) !== null;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: 32, gap: 16 }}>
        <Text accessibilityRole="header" style={{ fontSize: 30, fontWeight: '700' }}>{restoring ? 'Restore a backup' : 'Backup'}</Text>
        {restoring ? (
          <Text style={body}>You need your backup file and the recovery code you kept when you made it.</Text>
        ) : (
          <>
            <Text style={body}>Your rings, talks and notes are only on this phone. Uninstalling Kinship or losing the phone loses them, unless you have a backup file. The file holds the names, numbers and email addresses of people you've added something about. It isn't a copy of your contacts.</Text>
            {state.unreadable > 0 ? <Text style={body}>{state.unreadable === 1 ? "1 saved entry can't be read and won't be in the backup." : `${state.unreadable} saved entries can't be read and won't be in the backup.`}</Text> : null}

            <Section title="1. Keep your recovery code">
              <Text style={body}>The file is locked with this code. Write it down or save it in a password manager, not only on this phone. Without it, nobody can open the file.</Text>
              <Text selectable style={{ fontFamily: 'monospace', fontSize: 17, lineHeight: 26 }}>{state.recoveryCode}</Text>
              <Button label="Copy code" {...other} style={{ alignSelf: 'flex-start' }} onPress={() => void run('code', async () => ((await setStringAsync(state.recoveryCode)) ? 'Code copied.' : "Couldn't copy the code."), "Couldn't copy the code.")} />
              {said('code')}
            </Section>

            <Section title="2. Save a backup file">
              <Text style={body}>{state.lastBackupAt === undefined ? 'You have no backup yet.' : `Last backup made ${describeWhen(state.lastBackupAt, Date.now())}.`} Somewhere off this phone, such as Drive, is safest.</Text>
              <Button label="Send to Drive or another app" {...main} onPress={() => void run('save', async () => (await backUp('app'), 'Check that the file arrived in the app you chose.'), "Couldn't make the backup file.")} />
              <Button label="Save in a folder on this phone" {...other} onPress={() => void run('save', async () => ((await backUp('folder')) ? 'Backup file saved.' : undefined), "Couldn't save the backup file there.")} />
              {said('save')}
            </Section>
          </>
        )}

        <Section title="Restore from a file">
          <Text style={body}>This adds what's in the file to what's here. Newer changes on this phone are kept.</Text>
          <TextInput
            value={code}
            onChangeText={setCode}
            autoCapitalize="characters"
            autoCorrect={false}
            autoComplete="off"
            accessibilityLabel="Recovery code"
            placeholder="Recovery code"
            placeholderTextColor={t.muted}
            cursorColor={t.accent}
            style={{ fontFamily: 'monospace', fontSize: 17, color: t.text, backgroundColor: t.background, borderRadius: 16, paddingHorizontal: 14, minHeight: 56 }}
          />
          <Button
            label="Choose the file"
            {...other}
            disabled={busy || !ready}
            onPress={() =>
              void run('restore', async () => {
                const r = await restore(code);
                if (!r.ok) return RESTORE_MESSAGES[r.reason];
                setCode('');
                return 'Restored.';
              }, "Couldn't read that file.")
            }
          />
          {said('restore')}
          {restoring && result?.step === 'restore' && state.welcomed ? <Button label="Continue" {...main} onPress={() => router.back()} /> : null}
        </Section>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export default function BackupScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <Header />
      <Backup />
    </View>
  );
}
