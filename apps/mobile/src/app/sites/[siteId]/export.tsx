import { CircleCheck, CloudUpload, Download, FileSpreadsheet, FolderArchive, ListChecks } from 'lucide-react-native';
// F1–F6 on the phone: choose Excel + photos or Excel only, preflight checks, then share the files.
import { live } from '@renteknik/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { backend, kick, q, useEngine, useQuery } from '../../../data';
import { mb, preflight, runExport, type Progress } from '../../../export';
import { size } from '../../../theme.gen';
import { Btn, Card, Empty, IconTile, Screen, useTheme } from '../../../ui';

type Pf = Awaited<ReturnType<typeof preflight>>;

export default function ExportScreen() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const { s, c } = useTheme();
  const online = useEngine().online;
  const site = useQuery(() => q.site(siteId), [siteId]);
  const all = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]);
  const [mode, setMode] = useState<'zip' | 'xlsx'>('zip');
  const [pf, setPf] = useState<Pf | null>(null);
  const [anyway, setAnyway] = useState(false);
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'running'; p: Progress } | { kind: 'done'; files: string[] } | { kind: 'error'; msg: string }>({ kind: 'idle' });
  const panels = site && all ? all.filter((p) => new Set(live(site.zones).map((z) => z.id)).has(p.zoneId)) : [];
  const key = site ? site.updatedAt + panels.map((p) => p.updatedAt).join() : '';
  useEffect(() => { if (site) void preflight(site, panels).then(setPf); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (site === undefined || all === undefined) return null;
  if (!site || site.deletedAt) return <Screen><Card><Empty title="Site not found" text="It may have been deleted on another device." /></Card></Screen>;

  const waiting = pf?.waiting.length ?? 0;
  const blocked = mode === 'zip' && waiting > 0 && !anyway;
  const go = async () => {
    setState({ kind: 'running', p: { step: 'Starting', done: 0, total: 1 } });
    try {
      const who = await backend.role();
      const files = await runExport(site, panels, mode === 'zip', who?.name || 'Unknown', (p) => setState({ kind: 'running', p }));
      setState({ kind: 'done', files });
    } catch (e) { setState({ kind: 'error', msg: (e as Error).message ?? String(e) }); }
  };
  const check = (okay: boolean, label: string) => (
    <View style={s.numRow} key={label}><View style={[s.dot, { backgroundColor: okay ? c.ok : c.warn }]} /><Text style={[s.cap, { flex: 1 }]}>{label}</Text></View>
  );
  const option = (m: 'zip' | 'xlsx', title: string, sub: string) => (
    <Pressable key={m} onPress={() => setMode(m)} accessibilityRole="radio" accessibilityState={{ checked: mode === m }}
      style={[s.card, { flexDirection: 'row', alignItems: 'center', borderWidth: size.focus, borderColor: mode === m ? c.accent : 'transparent' }]}>
      <IconTile icon={m === 'zip' ? FolderArchive : FileSpreadsheet} tint={m === 'zip' ? c.logoB : c.typeMain} />
      <View style={{ flex: 1 }}><Text style={s.h2}>{title}</Text><Text style={s.cap}>{sub}</Text></View>
      {mode === m && <CircleCheck size={size.icon} color={c.accent} strokeWidth={2} />}
    </Pressable>
  );

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Export' }} />
      <Text style={s.cap}>{site.lastExportedAt ? `Last exported ${new Date(site.lastExportedAt).toLocaleString()}` : 'Not exported yet'}</Text>
      {state.kind === 'done' ? (
        <Card>
          <Empty icon={CircleCheck} title="Export ready" text={`${state.files.join(', ')} — save it to the client's SharePoint folder. The site is marked Exported.`}>
            <Btn label="Back to site" onPress={() => router.back()} />
            <Btn label="Export again" kind="ghost" onPress={() => setState({ kind: 'idle' })} />
          </Empty>
        </Card>
      ) : state.kind === 'running' ? (
        <Card title="Exporting…">
          <ActivityIndicator color={c.ink} />
          <Text style={s.cap}>{state.p.step}{state.p.total > 1 ? ` · ${state.p.done} / ${state.p.total}` : ''}</Text>
          <Text style={s.cap}>Keep the app open. When the share sheet appears, save to Files, OneDrive or SharePoint.</Text>
        </Card>
      ) : (
        <>
          {option('zip', 'Excel + photos (.zip)', pf ? `${pf.plan.photos.length} photos · about ${mb(pf.bytes)}${pf.bytes > 1024 ** 3 ? ' · split into 1 GB parts' : ''}` : '…')}
          {option('xlsx', 'Excel only', 'Scope and Hierarchy sheets with photo file names')}
          <Card title="Before you export" icon={ListChecks}>
            {check(waiting === 0, waiting ? `${waiting} photos still on another device (not uploaded)` : pf?.localOnly ? `All photos available · ${pf.localOnly} only on this phone so far` : 'All photos uploaded')}
            {check(!pf?.notSet, pf?.notSet ? `${pf.notSet} panels with type Not set` : 'Every panel has a type')}
            {check(!pf?.noBreaker, pf?.noBreaker ? `${pf.noBreaker} items without a breaker size` : 'Every item has a breaker size')}
            {blocked && (
              <View style={s.wrap}>
                <Btn label="Wait for sync" icon={CloudUpload} kind="accent" onPress={() => { kick(0); router.push('/sync'); }} />
                <Btn label="Export anyway" onPress={() => setAnyway(true)} />
              </View>
            )}
            {anyway && waiting > 0 && <Text style={s.cap}>The workbook gets a “Missing photos” sheet listing them.</Text>}
          </Card>
          {state.kind === 'error' && <Card><Text style={[s.body, { color: c.danger }]}>Export failed: {state.msg}</Text></Card>}
          <Btn label="Export" icon={Download} kind="primary" large disabled={!pf || blocked || (!online && mode === 'zip')} onPress={() => void go()} />
          {!online && mode === 'zip' && <Text style={s.cap}>Connect to export photos.</Text>}
        </>
      )}
    </Screen>
  );
}
