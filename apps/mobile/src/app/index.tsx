import { clientName, counts, name as nameCheck, type Panel, type Site } from '@renteknik/domain';
import { router } from 'expo-router';
import { useState } from 'react';
import { Building2, Camera, Layers, Plus, Search, Zap } from 'lucide-react-native';
import { Text, TextInput, View } from 'react-native';
import { createSite, q, useQuery, useSyncCounts } from '../data';
import { size } from '../theme.gen';
import { Bar, Btn, Card, Chip, Empty, Hero, Row, Screen, Sheet, Stat, useTheme } from '../ui';

export default function Sites() {
  const { s, c } = useTheme();
  const sites = useQuery(async () => (await q.sites()).filter((x) => !x.deletedAt));
  const panels = useQuery(async () => (await Promise.all((await q.sites()).map((x) => q.panels(x.id)))).flat().filter((p) => !p.deletedAt)) ?? [];
  const [needle, setNeedle] = useState('');
  const [creating, setCreating] = useState(false);
  const sync = useSyncCounts();
  if (!sites) return null;
  const tot = sites.map((x) => counts(x, panels)).reduce((a, k) => ({ panels: a.panels + k.panels, items: a.items + k.items, photos: a.photos + k.photos, notSet: a.notSet + k.notSet }), { panels: 0, items: 0, photos: 0, notSet: 0 });
  const n = needle.trim().toLowerCase();
  const hit = (x: Site) => !n || [x.siteName, x.clientName, x.address ?? '', ...panels.filter((p) => p.siteId === x.id).map((p) => p.name)].some((t) => t.toLowerCase().includes(n));
  const shown = sites.filter(hit).sort((a, b) => a.siteName.localeCompare(b.siteName, undefined, { sensitivity: 'base', numeric: true }));
  // A–Z sections by the site name's first letter; digits and symbols go under #.
  const letter = (x: Site) => { const ch = x.siteName.trim().charAt(0).toLocaleUpperCase(); return /\p{L}/u.test(ch) ? ch : '#'; };
  const byLetter = new Map<string, Site[]>();
  for (const x of shown) byLetter.set(letter(x), [...(byLetter.get(letter(x)) ?? []), x]);
  const groups = [...byLetter].sort(([a], [b]) => (a === '#' ? 1 : b === '#' ? -1 : a.localeCompare(b)));
  return (
    <Screen footer={<View style={{ position: 'absolute', right: s.pad.padding, bottom: s.pad.padding * 2 }}><Btn label="New site" icon={Plus} kind="primary" large onPress={() => setCreating(true)} /></View>}>
      <Hero kicker="RENTEKNIK · SITE SCOPING" title={`${sites.length} ${sites.length === 1 ? 'site' : 'sites'} on the go`}
        sub={sync.waiting + sync.failed ? `${sync.waiting + sync.failed} photos waiting to upload` : 'Everything on this phone is uploaded'}>
        <Bar parts={[[tot.panels - tot.notSet, c.logoA], [tot.notSet, c.ink2]]} />
        <Text style={s.heroSub}>{tot.panels ? `${Math.round(((tot.panels - tot.notSet) / tot.panels) * 100)}% of panels have a type` : 'No panels yet'}</Text>
      </Hero>
      <View style={s.wrap}>
        <Stat icon={Layers} tint={c.typePanel} value={tot.panels} label="Panels" />
        <Stat icon={Zap} tint={c.typeMain} value={tot.items} label="Breakers" />
        <Stat icon={Camera} tint={c.logoB} value={tot.photos} label="Photos" />
      </View>
      <View style={[s.input, s.numRow, { paddingHorizontal: size.s4 }]}>
        <Search size={size.icon} color={c.ink3} strokeWidth={1.75} />
        <TextInput style={[s.body, { flex: 1, minHeight: size.tap }]} placeholder="Search sites and panels" placeholderTextColor={c.ink3} value={needle} onChangeText={setNeedle} clearButtonMode="while-editing" accessibilityLabel="Search sites and panels" />
      </View>
      <Card title="Sites" icon={Building2}>
        {sites.length === 0 ? <Empty title="Scope your first site" text="Create a site here at the client. Sites made on the laptop appear here live." />
          : shown.length === 0 ? <Empty title="No matches" text={`Nothing matches “${needle}”.`} />
          : groups.map(([l, xs]) => (
            <View key={l}>
              <Text style={[s.label, { color: c.accent, paddingTop: size.s2 }]} accessibilityRole="header">{l}</Text>
              {xs.map((x) => <SiteRow key={x.id} site={x} panels={panels} />)}
            </View>
          ))}
      </Card>
      <NewSite visible={creating} onClose={() => setCreating(false)} />
    </Screen>
  );
}

function SiteRow({ site, panels }: { site: Site; panels: Panel[] }) {
  const { c } = useTheme();
  const k = counts(site, panels);
  const waiting = useQuery(() => q.unsynced(site.id), [site.id]) ?? 0;
  return (
    <Row href={`/sites/${site.id}`} icon={Building2}
      tint={site.status === 'exported' ? c.ok : waiting ? c.warn : c.logoA} title={site.siteName} sub={`${site.clientName} · ${k.zones} zones · ${k.panels} panels · ${k.items} items · ${k.photos} photos`}
      right={waiting > 0 ? <Chip label={`${waiting} waiting`} tone="warn" /> : site.status === 'exported' ? <Chip label="Exported" tone="ok" /> : k.notSet > 0 ? <Chip label={`${k.notSet} not set`} /> : undefined} />
  );
}

function NewSite({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { s, c } = useTheme();
  const [f, setF] = useState({ clientName: '', siteName: '', address: '', notes: '' });
  const ok = !!(clientName(f.clientName).ok && f.clientName.trim() && nameCheck(f.siteName).ok && f.siteName.trim());
  const save = async () => {
    if (!ok) return;
    const site = await createSite(f);
    setF({ clientName: '', siteName: '', address: '', notes: '' });
    onClose();
    router.push(`/sites/${site.id}`);
  };
  const field = (key: 'clientName' | 'siteName' | 'address', label: string, first = false) => (
    <View style={s.field} key={key}>
      <Text style={s.label}>{label}</Text>
      <TextInput style={s.input} value={f[key]} autoFocus={first} maxLength={120} onChangeText={(v) => setF({ ...f, [key]: v })} placeholderTextColor={c.ink3} accessibilityLabel={label} returnKeyType="next" />
    </View>
  );
  return (
    <Sheet visible={visible} title="New site" onClose={onClose}>
      {field('clientName', 'Client *', true)}
      {field('siteName', 'Site name *')}
      {field('address', 'Address')}
      <Btn label="Create site" kind="primary" large disabled={!ok} onPress={() => void save()} />
    </Sheet>
  );
}
