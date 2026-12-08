import { Images, Plus, SlidersHorizontal, Trash2, Zap } from 'lucide-react-native';
import { amps, itemLabel, live, STANDARD_VOLTAGES, voltage, type Item, type Panel } from '@renteknik/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import * as repo from '../../../../data';
import { q, useQuery } from '../../../../data';
import { fromCamera, fromLibrary } from '../../../../pick';
import { ownPhotos, RATING_PRESETS } from '../../../../photos';
import { size } from '../../../../theme.gen';
import { Btn, Card, Chip, confirm, Empty, NumberField, PhotoStrip, Picker, Row, Screen, Segmented, TextField, Thumb, toast, useTheme, Viewer } from '../../../../ui';

function ItemRow({ panel, item }: { panel: Panel; item: Item }) {
  const { s, c } = useTheme();
  const first = ownPhotos(panel.photos, item.id)[0];
  return (
    <Row href={`/sites/${panel.siteId}/items/${item.id}`} title={itemLabel(item)} sub={item.notes || undefined}
      left={first ? <Thumb photo={first} small /> : <View style={[s.tile, s.tileSm]}><Zap size={size.icon} color={c.ink3} strokeWidth={1.75} /></View>}
      right={item.breakerA ? <Chip label={`${item.breakerA} A`} /> : <Chip label="No breaker" tone="warn" />} />
  );
}

export default function PanelScreen() {
  const { siteId, panelId } = useLocalSearchParams<{ siteId: string; panelId: string }>();
  const { s, c } = useTheme();
  const panels = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]);
  const [view, setView] = useState<number | null>(null);
  if (panels === undefined) return null;
  const panel = panels.find((p) => p.id === panelId);
  if (!panel) return <Screen><Card><Empty title="Panel not found" text="It may have been deleted on another device." /></Card></Screen>;
  const items = live(panel.items).sort((a, b) => b.number - a.number); // newest first while capturing
  const photos = ownPhotos(panel.photos, panel.id);
  const feeders: [string, string][] = [['', 'Not set'], ['utility', 'Utility'], ...panels.filter((p) => p.id !== panel.id).sort((a, b) => a.name.localeCompare(b.name)).map((p): [string, string] => [p.id, p.name])];
  const save = (patch: Parameters<typeof repo.updatePanel>[1]) => repo.updatePanel(panel, patch).catch((e: Error) => toast(e.message));
  const owner = { siteId, ownerType: 'panel' as const, ownerId: panel.id, panelId: panel.id };
  return (
    <View style={s.screen}>
      <Stack.Screen options={{ title: panel.name }} />
      <Screen>
        <Card title={`Items · ${items.length}`} icon={Zap} action={<Btn label="No photo" icon={Plus} onPress={() => void repo.addItem(panel)} />}>
          {items.length === 0 ? <Empty title="Shoot the first breaker" text="Each photo creates the next item — Item 1, Item 2… Name them later." />
            : items.map((i) => <ItemRow key={i.id} panel={panel} item={i} />)}
        </Card>
        <Card title="Panel details" icon={SlidersHorizontal}>
          <View style={s.field}><Text style={s.label}>Type</Text><Segmented value={panel.panelType} onChange={(t) => void save({ panelType: t })} /></View>
          <TextField label="Name" value={panel.name} required onCommit={(v) => void save({ name: v.trim() })} />
          <NumberField label="Rating" unit="A" value={panel.ratingA} presets={RATING_PRESETS} check={amps} onCommit={(v) => void save({ ratingA: v })} />
          <NumberField label="Voltage" unit="V" value={panel.voltageV} presets={STANDARD_VOLTAGES} check={voltage} onCommit={(v) => void save({ voltageV: v })} />
          <Picker label="Fed from" value={panel.fedFrom ?? ''} options={feeders} onChange={(v) => void save({ fedFrom: v || null })} />
          <TextField label="Notes" multiline value={panel.notes} onCommit={(v) => void save({ notes: v })} />
        </Card>
        <Card title={`Panel photos · ${photos.length}`} icon={Images}>
          <PhotoStrip photos={photos} onOpen={setView}
            onCamera={() => void fromCamera().then((f) => (f.length ? repo.addPhotos(owner, f) : []))}
            onLibrary={() => void fromLibrary().then((f) => (f.length ? repo.addPhotos(owner, f) : []))} />
        </Card>
        <Btn label="Delete panel" icon={Trash2} kind="ghost" onPress={() => confirm('Delete panel?', `“${panel.name}” and its ${items.length} items disappear from every device.`, 'Delete panel', () => {
          void repo.deletePanel(panel); router.back();
        })} />
      </Screen>
      <Pressable onPress={() => router.push(`/capture/${siteId}/${panel.id}`)} accessibilityRole="button" accessibilityLabel="Open camera: each photo is the next item"
          style={({ pressed }) => [{ position: 'absolute', right: size.margin, bottom: size.margin * 3, width: size.capture, height: size.capture, borderRadius: size.capture,
            backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center', borderWidth: size.ring, borderColor: c.surface }, pressed && s.dim]}>
          <Text style={[s.label, s.btnTextOn]}>Shoot</Text>
      </Pressable>
      {view !== null && <Viewer photos={photos} start={view} onClose={() => setView(null)} onDelete={(p) => void repo.deletePhoto(repo.panelPath(siteId, panel.id), p.id)} />}
    </View>
  );
}
