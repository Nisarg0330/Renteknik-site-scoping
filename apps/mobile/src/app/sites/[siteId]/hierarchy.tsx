import { CircleCheck, GitFork, PieChart, TriangleAlert } from 'lucide-react-native';
// D1–D6 on the phone: completion gauge, issues, an editor (one card per panel) and the feeder tree.
import { amps, buildHierarchy, ISSUE_LABEL, itemLabel, live, voltage, type HierRow, type Panel, type Site } from '@renteknik/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as repo from '../../../data';
import { q, useQuery } from '../../../data';
import { size } from '../../../theme.gen';
import { Card, Empty, NumberField, Picker, Row, Screen, Segmented, toast, TypeTag, TYPE_LABEL, useTheme } from '../../../ui';

const TYPES = ['main', 'submain', 'panel', 'unset'] as const;

export default function Hierarchy() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const { s } = useTheme();
  const site = useQuery(() => q.site(siteId), [siteId]);
  const all = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]);
  const [view, setView] = useState<'editor' | 'tree'>('editor');
  if (site === undefined || all === undefined) return null;
  if (!site || site.deletedAt) return <Screen><Card><Empty title="Site not found" text="It may have been deleted on another device." /></Card></Screen>;
  const zoneIds = new Set(live(site.zones).map((z) => z.id));
  const panels = all.filter((p) => zoneIds.has(p.zoneId));
  const rows = buildHierarchy(panels, site.zones);
  return (
    <Screen>
      <Stack.Screen options={{ title: 'Hierarchy' }} />
      {panels.length === 0 ? <Card><Empty title="No panels yet" text="Add zones and panels first; they all appear here to wire up." /></Card> : (
        <>
          <Gauge panels={panels} />
          <Issues rows={rows} siteId={siteId} />
          <View style={s.seg}>
            {(['editor', 'tree'] as const).map((v) => (
              <Pressable key={v} style={[s.segBtn, view === v && s.segOn]} onPress={() => setView(v)} accessibilityRole="tab" accessibilityState={{ selected: view === v }}>
                <Text style={s.label}>{v === 'editor' ? 'Editor' : 'Tree'}</Text>
              </Pressable>
            ))}
          </View>
          {view === 'editor' ? <Editor site={site} panels={panels} /> : <Card title={site.siteName} icon={GitFork}><Tree rows={rows} siteId={siteId} /></Card>}
        </>
      )}
    </Screen>
  );
}

function Gauge({ panels }: { panels: Panel[] }) {
  const { s, c } = useTheme();
  const n = (t: Panel['panelType']) => panels.filter((p) => p.panelType === t).length;
  const set = panels.length - n('unset');
  const pct = panels.length ? Math.round((set / panels.length) * 100) : 0;
  const colour = { main: c.typeMain, submain: c.typeSubmain, panel: c.typePanel, unset: c.typeUnset };
  return (
    <Card title="Hierarchy completion" icon={PieChart} action={<Text style={s.h1}>{pct}%</Text>}>
      <View style={{ flexDirection: 'row', height: size.gaugeH, borderRadius: size.rPill, overflow: 'hidden', backgroundColor: c.surfaceSunken }}
        accessibilityLabel={`${set} of ${panels.length} panels have a type`}>
        {TYPES.map((t) => n(t) > 0 && <View key={t} style={{ flexGrow: n(t), backgroundColor: colour[t] }} />)}
      </View>
      <View style={s.wrap}>{TYPES.map((t) => <View key={t} style={s.numRow}><TypeTag type={t} /><Text style={s.cap}>{n(t)}</Text></View>)}</View>
    </Card>
  );
}

function Issues({ rows, siteId }: { rows: HierRow[]; siteId: string }) {
  const { s, c } = useTheme();
  const panelIssues = rows.filter((r) => !r.item && r.issues.length);
  const noBreaker = rows.filter((r) => r.item && r.issues.length);
  if (!panelIssues.length && !noBreaker.length) return <Card icon={CircleCheck} title="No issues"><Text style={[s.cap, { color: c.ok }]}>No issues: every panel has a type, rating and voltage.</Text></Card>;
  return (
    <Card title={`Issues · ${panelIssues.length + (noBreaker.length ? 1 : 0)}`} icon={TriangleAlert}>
      {panelIssues.map((r) => {
        const red = r.issues.some((i) => i === 'orphan' || i === 'exceeds_parent');
        return <Row key={r.panel.id} href={`/sites/${siteId}/panels/${r.panel.id}`} title={r.panel.name}
          icon={TriangleAlert} tint={red ? c.danger : c.warn} sub={r.issues.map((i) => ISSUE_LABEL[i]).join(' · ')} />;
      })}
      {noBreaker.length > 0 && <Text style={s.cap}>{noBreaker.length} items have no breaker size.</Text>}
    </Card>
  );
}

function Editor({ site, panels }: { site: Site; panels: Panel[] }) {
  const { s } = useTheme();
  const sorted = [...panels].sort((a, b) => (site.zones[a.zoneId]?.order ?? 0) - (site.zones[b.zoneId]?.order ?? 0) || a.order - b.order);
  const save = (p: Panel, patch: Parameters<typeof repo.updatePanel>[1]) => repo.updatePanel(p, patch).catch((e: Error) => toast(e.message));
  return (
    <>
      {sorted.map((p) => (
        <Card key={p.id}>
          <Pressable onPress={() => router.push(`/sites/${site.id}/panels/${p.id}`)} accessibilityRole="link">
            <Text style={s.h2}>{p.name} <Text style={s.cap}>{site.zones[p.zoneId]?.name}</Text></Text>
          </Pressable>
          <Segmented value={p.panelType} onChange={(t) => void save(p, { panelType: t })} />
          <Picker label="Fed from" value={p.fedFrom ?? ''} onChange={(v) => void save(p, { fedFrom: v || null })}
            options={[['', 'Not set'], ['utility', 'Utility'], ...sorted.filter((x) => x.id !== p.id).map((x): [string, string] => [x.id, x.name])]} />
          <View style={[s.numRow, { alignItems: 'flex-start', gap: size.s3 }]}>
            <View style={{ flex: 1 }}><NumberField label="Rating" unit="A" value={p.ratingA} check={amps} onCommit={(v) => void save(p, { ratingA: v })} /></View>
            <View style={{ flex: 1 }}><NumberField label="Voltage" unit="V" value={p.voltageV} check={voltage} onCommit={(v) => void save(p, { voltageV: v })} /></View>
          </View>
        </Card>
      ))}
    </>
  );
}

function Tree({ rows, siteId }: { rows: HierRow[]; siteId: string }) {
  const { s, c } = useTheme();
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setClosed((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const shown: HierRow[] = [];
  let hideBelow: number | null = null;
  for (const r of rows) {
    if (hideBelow !== null && r.depth > hideBelow) continue;
    hideBelow = null;
    shown.push(r);
    if (!r.item && closed.has(r.panel.id)) hideBelow = r.depth;
  }
  const pad = (d: number) => ({ paddingLeft: d * size.indent });
  return (
    <View>
      <Text style={s.body}>Utility</Text>
      {shown.map((r) => r.item ? (
        <Pressable key={r.item.id} style={[s.row, pad(r.depth + 1)]} onPress={() => router.push(`/sites/${siteId}/items/${r.item!.id}`)} accessibilityRole="link">
          <Text style={[s.cap, { flex: 1 }]}>{itemLabel(r.item)}</Text>
          <Text style={[s.cap, !r.item.breakerA && { color: c.warn }]}>{r.item.breakerA ? `${r.item.breakerA} A` : '— A'}</Text>
        </Pressable>
      ) : (
        <View key={r.panel.id} style={[s.row, pad(r.depth + 1), r.issues.length > 0 && { backgroundColor: c.surfaceSunken }]}>
          <Pressable onPress={() => toggle(r.panel.id)} hitSlop={size.s3} accessibilityRole="button" accessibilityLabel={closed.has(r.panel.id) ? 'Expand' : 'Collapse'}>
            <Text style={s.label}>{closed.has(r.panel.id) ? '▸' : '▾'}</Text>
          </Pressable>
          <Pressable style={s.grow} onPress={() => router.push(`/sites/${siteId}/panels/${r.panel.id}`)} accessibilityRole="link">
            <Text style={s.body}>{r.panel.name} <Text style={s.cap}>{r.zoneName} · {TYPE_LABEL[r.panel.panelType]}</Text></Text>
            <Text style={s.cap}>{r.panel.ratingA ?? '—'} A · {r.panel.voltageV ?? '—'} V</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}
