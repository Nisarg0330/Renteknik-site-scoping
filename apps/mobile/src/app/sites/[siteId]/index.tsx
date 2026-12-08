import { live, type Site } from '@renteknik/domain';
import * as DocumentPicker from 'expo-document-picker';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Download, FileText, GitFork, Layers, MapPin, Pencil, Plus, StickyNote, Zap } from 'lucide-react-native';
import { Linking, Pressable, Text, View } from 'react-native';
import * as repo from '../../../data';
import { backend, keep, q, useCanEdit, useQuery } from '../../../data';
import { counts } from '@renteknik/domain';
import { Bar, Btn, Card, Chip, confirm, Empty, Hero, NameSheet, Row, Screen, Sheet, Stat, TextField, toast, useTheme } from '../../../ui';

import { size } from '../../../theme.gen';

type Tab = 'zones' | 'documents' | 'notes';

export default function SiteScreen() {
  const { siteId } = useLocalSearchParams<{ siteId: string }>();
  const { s, c } = useTheme();
  const site = useQuery(() => q.site(siteId), [siteId]);
  const panels = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]) ?? [];
  const [tab, setTab] = useState<Tab>('zones');
  const [sheet, setSheet] = useState<'zone' | 'edit' | null>(null);
  const canDelete = useCanEdit();
  if (site === undefined) return null;
  if (!site || site.deletedAt) return <Screen><Card><Empty title="Site not found" text="It may have been deleted on another device." /></Card></Screen>;
  const zones = live(site.zones).sort((a, b) => a.order - b.order);
  const k = counts(site, panels);
  return (
    <Screen>
      <Stack.Screen options={{ title: site.siteName }} />
      <Hero kicker={site.clientName.toUpperCase()} title={site.siteName} sub={site.address ?? undefined}>
        <Bar parts={[[k.panels - k.notSet, c.logoA], [k.notSet, c.ink2]]} />
        <View style={s.cardHead}>
          <Text style={s.heroSub}>{k.panels ? `${Math.round(((k.panels - k.notSet) / k.panels) * 100)}% of panels have a type` : 'No panels yet'}</Text>
          {site.status === 'exported' ? <Chip label="Exported" tone="ok" /> : <Btn label="Edit" icon={Pencil} kind="ghost" onPress={() => setSheet('edit')} />}
        </View>
      </Hero>
      <View style={s.wrap}>
        <Stat icon={MapPin} tint={c.logoA} value={k.zones} label="Zones" />
        <Stat icon={Layers} tint={c.typePanel} value={k.panels} label="Panels" onPress={() => router.push(`/sites/${siteId}/hierarchy`)} />
        <Stat icon={Zap} tint={c.typeMain} value={k.items} label="Breakers" />
      </View>
      <View style={s.wrap}>
        <View style={{ flex: 1 }}><Btn label="Hierarchy" icon={GitFork} large onPress={() => router.push(`/sites/${siteId}/hierarchy`)} /></View>
        <View style={{ flex: 1 }}><Btn label="Export" icon={Download} kind="primary" large onPress={() => router.push(`/sites/${siteId}/export`)} /></View>
      </View>
      <View style={s.seg}>
        {(['zones', 'documents', 'notes'] as const).map((t) => {
          const Icon = { zones: MapPin, documents: FileText, notes: StickyNote }[t];
          return (
            <Pressable key={t} style={[s.segBtn, tab === t && s.segOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} onPress={() => setTab(t)}>
              <Icon size={size.icon * 0.8} color={tab === t ? c.accent : c.ink2} strokeWidth={1.75} />
              <Text style={[s.label, tab === t && { color: c.ink }]}>{t[0]!.toUpperCase() + t.slice(1)}</Text>
            </Pressable>
          );
        })}
      </View>

      {tab === 'zones' && (
        <Card title={`Zones · ${zones.length}`} icon={MapPin} action={<Btn label="Add zone" icon={Plus} onPress={() => setSheet('zone')} />}>
          {zones.length === 0 ? <Empty title="Add the first zone" text="A zone is an area of the site — Basement, Roof, Unit 2. Panels live inside zones." />
            : zones.map((z) => {
              const ps = panels.filter((p) => p.zoneId === z.id);
              const photos = live(site.photos).filter((p) => p.ownerId === z.id).length;
              return <Row key={z.id} href={`/sites/${siteId}/zones/${z.id}`} icon={MapPin} tint={c.logoA} title={z.name} sub={`${ps.length} panels · ${ps.reduce((n, p) => n + live(p.items).length, 0)} items · ${photos} zone photos`} />;
            })}
        </Card>
      )}
      {tab === 'documents' && <Documents site={site} />}
      {tab === 'notes' && <Card><TextField label="Site notes" multiline value={site.notes} placeholder="Access, contacts, hazards…" onCommit={(v) => void repo.updateSite(site.id, { notes: v })} /></Card>}

      <NameSheet visible={sheet === 'zone'} title="Add zone" label="Zone name" onClose={() => setSheet(null)}
        onSave={(n) => void repo.addZone(siteId, n).then((z) => router.push(`/sites/${siteId}/zones/${z.id}`))} />
      <Sheet visible={sheet === 'edit'} title="Site details" onClose={() => setSheet(null)}>
        <TextField label="Client" value={site.clientName} required onCommit={(v) => void repo.updateSite(site.id, { clientName: v.trim() })} />
        <TextField label="Site name" value={site.siteName} required onCommit={(v) => void repo.updateSite(site.id, { siteName: v.trim() })} />
        <TextField label="Address" value={site.address ?? ''} onCommit={(v) => void repo.updateSite(site.id, { address: v.trim() || null })} />
        {canDelete && <Btn label="Delete site" kind="ghost" onPress={() => confirm('Delete site?', `“${site.siteName}” and everything in it disappears from every device.`, 'Delete site', () => {
          setSheet(null); void repo.deleteSite(site.id); router.back();
        })} />}
      </Sheet>
    </Screen>
  );
}

function Documents({ site }: { site: Site }) {
  const { c } = useTheme();
  const docs = live(site.docs).sort((a, b) => a.filename.localeCompare(b.filename));
  const [busy, setBusy] = useState(false);
  const add = async () => {
    const r = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
    if (r.canceled) return;
    setBusy(true);
    for (const a of r.assets) {
      try { await repo.addDocument(site.id, { ...(await keep({ uri: a.uri, mimeType: a.mimeType, fileName: a.name })), name: a.name }); }
      catch (e) { toast((e as Error).message); }
    }
    setBusy(false);
  };
  const open = async (assetId: string | null) => {
    if (!assetId) return toast('Still uploading from the laptop that added it.');
    try { await Linking.openURL(await backend.assetUrl(assetId)); } catch (e) { toast((e as Error).message); }
  };
  return (
    <Card title={`Documents · ${docs.length}`} icon={FileText} action={<Btn label={busy ? 'Uploading…' : 'Add'} icon={Plus} disabled={busy} onPress={() => void add()} />}>
      {docs.length === 0 ? <Empty title="No documents" text="Single-line diagrams, panel schedules, past quotes. PDFs and images, up to 20 MB. Needs a connection." />
        : docs.map((d) => (
          <Row key={d.id} icon={FileText} tint={c.logoB} title={d.filename} sub={`${(d.bytes / 1048576).toFixed(1)} MB`} onPress={() => void open(d.assetId)}
            right={<Btn label="Remove" kind="ghost" onPress={() => confirm('Remove document?', `${d.filename} disappears from every device.`, 'Remove', () => void repo.deleteDocument(site.id, d.id))} />} />
        ))}
    </Card>
  );
}
