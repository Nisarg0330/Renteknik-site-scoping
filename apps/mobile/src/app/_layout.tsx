import { CloudAlert, CloudCheck, CloudOff, CloudUpload, Settings } from 'lucide-react-native';
import type { Session } from '@supabase/supabase-js';
import { router, Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { backend, hooks, sb, startPhoneSync, useSyncStatus, type SyncStatus } from '../data';
import { size } from '../theme.gen';
import { Btn, Card, ThemeProvider, useTheme } from '../ui';

export default function Root() {
  return <SafeAreaProvider><ThemeProvider><Gate /></ThemeProvider></SafeAreaProvider>;
}

function Gate() {
  const { c, s } = useTheme();
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [member, setMember] = useState<boolean | undefined>(undefined);
  useEffect(() => {
    void sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    setMember(undefined);
    if (!session) return;
    void backend.role().then((r) => {
      setMember(!!r);
      if (r) { hooks.actor = session.user.id; startPhoneSync(); }
    });
  }, [session]);

  const bar = <StatusBar style="auto" />;
  if (session === undefined || (session && member === undefined)) return <View style={[s.screen, { justifyContent: 'center' }]}>{bar}<ActivityIndicator color={c.ink} /></View>;
  if (!session) return <Outside>{bar}<SignIn /></Outside>;
  if (!member) return (
    <Outside>{bar}
      <Card title="Almost there"><Text style={s.cap}>You're signed in, but the owner hasn't added you to the team yet. Ask them to add you, then reopen the app.</Text>
        <Btn label="Sign out" onPress={() => void sb.auth.signOut()} /></Card>
    </Outside>
  );
  return (
    <>
      {bar}
      <Stack screenOptions={{
        headerStyle: { backgroundColor: c.canvas }, headerTintColor: c.ink, headerShadowVisible: false, contentStyle: { backgroundColor: c.canvas },
        headerRight: () => <HeaderActions />,
      }}>
        <Stack.Screen name="index" options={{ title: 'Sites' }} />
        <Stack.Screen name="capture/[siteId]/[panelId]" options={{ headerShown: false, presentation: 'fullScreenModal', animation: 'fade' }} />
        <Stack.Screen name="sync" options={{ title: 'Sync', presentation: 'modal', headerRight: undefined }} />
        <Stack.Screen name="settings" options={{ title: 'Settings', presentation: 'modal', headerRight: undefined }} />
      </Stack>
    </>
  );
}

function Outside({ children }: { children: React.ReactNode }) {
  const { s, c } = useTheme();
  return (
    <SafeAreaView style={[s.screen, s.pad, { justifyContent: 'center' }]}>
      <View style={{ alignItems: 'center', gap: size.s2 }}>
        <View style={{ width: size.logoTile, height: size.logoTile }}>
          <View style={{ position: 'absolute', left: 0, top: 0, width: size.s7, height: size.s7, borderRadius: size.rPill, backgroundColor: c.logoA }} />
          <View style={{ position: 'absolute', right: 0, bottom: 0, width: size.s6, height: size.s6, borderRadius: size.rPill, backgroundColor: c.logoB }} />
        </View>
        <Text style={s.h1}>Site Scoping</Text>
        <Text style={s.cap}>Renteknik · equipment-level scoping</Text>
      </View>
      {children}
    </SafeAreaView>
  );
}

function SignIn() {
  const { s, c } = useTheme();
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setMsg(null);
    const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw });
    if (error) setMsg(error.code === 'invalid_credentials' ? 'Wrong email or password.' : error.message);
    setBusy(false);
  };
  const reset = async () => {
    if (!email.trim()) return setMsg('Type your email first.');
    const { error } = await sb.auth.resetPasswordForEmail(email.trim());
    setMsg(error ? error.message : 'Password reset email sent.');
  };
  return (
    <Card title="Sign in">
      <Text style={s.label}>Work email</Text>
      <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="email" keyboardType="email-address" textContentType="username" accessibilityLabel="Work email" placeholderTextColor={c.ink3} />
      <Text style={s.label}>Password</Text>
      <TextInput style={s.input} value={pw} onChangeText={setPw} secureTextEntry autoComplete="current-password" textContentType="password" onSubmitEditing={() => void go()} accessibilityLabel="Password" />
      {msg && <Text style={[s.cap, { color: c.danger }]}>{msg}</Text>}
      <Btn label={busy ? 'Signing in…' : 'Sign in'} kind="primary" large disabled={busy} onPress={() => void go()} />
      <Btn label="Forgot password" kind="ghost" onPress={() => void reset()} />
    </Card>
  );
}

const LABEL = (st: SyncStatus) => ({
  synced: 'Synced', waiting: `${'n' in st ? st.n : 0} waiting`, saving: 'Saving…', offline: `Offline${'n' in st && st.n ? ` · ${st.n}` : ''}`, issue: `${'n' in st ? st.n : 0} issues`, local: 'Not connected',
})[st.kind];

function HeaderActions() {
  const { s, c } = useTheme();
  const st = useSyncStatus();
  const tone = st.kind === 'synced' ? c.ok : st.kind === 'issue' ? c.danger : st.kind === 'saving' ? c.accent : c.warn;
  const SyncIcon = st.kind === 'synced' ? CloudCheck : st.kind === 'offline' || st.kind === 'local' ? CloudOff : st.kind === 'issue' ? CloudAlert : CloudUpload;
  return (
    <View style={[s.numRow, { gap: size.s2 }]}>
      <Pressable style={[s.chip, { backgroundColor: tone + '1F' }]} onPress={() => router.push('/sync')} accessibilityRole="button" accessibilityLabel={`Sync status: ${LABEL(st)}`}>
        <SyncIcon size={size.icon * 0.8} color={tone} strokeWidth={2} /><Text style={[s.chipText, { color: tone }]}>{LABEL(st)}</Text>
      </Pressable>
      <Pressable style={[s.chip, { width: size.chipH, paddingHorizontal: 0 }]} onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings">
        <Settings size={size.icon * 0.8} color={c.ink} strokeWidth={1.75} />
      </Pressable>
    </View>
  );
}
