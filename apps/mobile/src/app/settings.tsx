import { ArchiveRestore, BookOpen, Gauge, Info, LogOut, UserRound } from 'lucide-react-native';
import { captureMinutes, type Site } from '@renteknik/domain';
import Constants from 'expo-constants';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { backend, q, restoreSite, sb, syncCounts, useQuery, useSyncCounts, wipe } from '../data';
import { Btn, Card, confirm, Row, Screen, useTheme } from '../ui';

export default function Settings() {
  const { s } = useTheme();
  const [who, setWho] = useState<{ email: string; name: string; role: string } | null>(null);
  useEffect(() => {
    void Promise.all([sb.auth.getSession(), backend.role()]).then(([{ data }, r]) =>
      setWho({ email: data.session?.user.email ?? '', name: r?.name ?? '', role: r?.role ?? '' }));
  }, []);
  const signOut = async () => {
    const c = await syncCounts();
    const out = async () => { await wipe(); await sb.auth.signOut(); };
    if (c.outbox || c.waiting || c.failed) {
      confirm('Not everything is uploaded', `${c.outbox} changes and ${c.waiting + c.failed} photos are only on this phone. Signing out deletes them.`, 'Sign out anyway', () => void out());
    } else void out();
  };
  return (
    <Screen>
      <Card title="Signed in" icon={UserRound}>
        <Text style={s.body}>{who?.name || who?.email}</Text>
        <Text style={s.cap}>{who?.email} · {who?.role ? who.role[0]!.toUpperCase() + who.role.slice(1) : ''}</Text>
        <Btn label="Sign out" icon={LogOut} onPress={() => void signOut()} />
      </Card>
      <Card><Row href="/help" icon={BookOpen} title="Getting started guide" sub="The two rules, capture, sync, hierarchy, export" /></Card>
      {(who?.role === 'owner' || who?.role === 'editor') && <PilotMetrics />}
      {who?.role === 'owner' && <DeletedSites />}
      <Card title="About" icon={Info}>
        <Text style={s.cap}>Site Scoping {Constants.expoConfig?.version ?? ''} · Pilot</Text>
        <Text style={s.cap}>Folder import is on the laptop app.</Text>
      </Card>
    </Screen>
  );
}

/** PRD success metrics, measured from the data on this phone. */
function PilotMetrics() {
  const { s, c } = useTheme();
  const sync = useSyncCounts();
  const data = useQuery(async () => {
    const sites = (await q.sites()).filter((x) => !x.deletedAt);
    const panels = (await Promise.all(sites.map((x) => q.panels(x.id)))).flat().filter((p) => !p.deletedAt);
    return { sites, panels };
  });
  if (!data) return null;
  const { sites, panels } = data;
  const by = (id: string) => sites.find((x) => x.id === id);
  const mins = captureMinutes(panels.filter((p) => by(p.siteId)?.source === 'app'));
  const exp = panels.filter((p) => by(p.siteId)?.status === 'exported');
  const notSetPct = exp.length ? Math.round((exp.filter((p) => p.panelType === 'unset').length / exp.length) * 100) : null;
  const unsent = sync.waiting + sync.failed;
  const row = (label: string, value: string, target: string, ok: boolean | null) => (
    <View key={label} style={s.numRow}>
      <View style={{ flex: 1 }}><Text style={s.body}>{label}</Text><Text style={s.cap}>Target: {target}</Text></View>
      <Text style={[s.h2, ok !== null && { color: ok ? c.ok : c.warn }]}>{value}</Text>
    </View>
  );
  return (
    <Card title="Pilot metrics" icon={Gauge}>
      {row('Time to capture one panel', mins === null ? '—' : `${mins.toFixed(1)} min`, 'under 5 min (median, panels with 10+ breakers)', mins === null ? null : mins < 5)}
      {row('Sites scoped in the app', `${sites.filter((x) => x.source === 'app').length}`, 'all new sites', null)}
      {row('Sites imported', `${sites.filter((x) => x.source === 'import').length}`, "all active clients' folders", null)}
      {row('Photos not uploaded (this phone)', `${unsent}`, '0 when leaving site', unsent === 0)}
      {row('Panels “Not set” on exported sites', notSetPct === null ? '—' : `${notSetPct}%`, 'under 5%', notSetPct === null ? null : notSetPct < 5)}
    </Card>
  );
}

/** Owner only: soft-deleted sites can be brought back (PRD permissions). */
function DeletedSites() {
  const deleted = useQuery(async () => (await q.sites()).filter((x) => x.deletedAt)) ?? [];
  if (!deleted.length) return null;
  return (
    <Card title={`Deleted sites · ${deleted.length}`} icon={ArchiveRestore}>
      {deleted.map((x: Site) => (
        <Row key={x.id} title={x.siteName} sub={`${x.clientName} · deleted ${new Date(x.deletedAt!).toLocaleDateString()}`}
          right={<Btn label="Restore" onPress={() => void restoreSite(x.id)} />} />
      ))}
    </Card>
  );
}
