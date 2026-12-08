import { ChevronLeft, ChevronRight, Images, Trash2 } from 'lucide-react-native';
import { amps, itemLabel, live } from '@renteknik/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import * as repo from '../../../../data';
import { q, useQuery } from '../../../../data';
import { fromCamera, fromLibrary } from '../../../../pick';
import { BREAKER_PRESETS, ownPhotos } from '../../../../photos';
import { Btn, Card, confirm, Empty, NumberField, PhotoStrip, Screen, TextField, useTheme, Viewer } from '../../../../ui';

export default function ItemScreen() {
  const { siteId, itemId } = useLocalSearchParams<{ siteId: string; itemId: string }>();
  const { s } = useTheme();
  const panels = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]);
  const [view, setView] = useState<number | null>(null);
  if (panels === undefined) return null;
  const panel = panels.find((p) => p.items[itemId] && !p.items[itemId]!.deletedAt);
  const item = panel?.items[itemId];
  if (!panel || !item) return <Screen><Card><Empty title="Item not found" text="It may have been deleted on another device." /></Card></Screen>;
  const photos = ownPhotos(panel.photos, itemId);
  const ordered = live(panel.items).sort((a, b) => a.number - b.number);
  const at = ordered.findIndex((i) => i.id === itemId);
  const prev = ordered[at - 1], next = ordered[at + 1];
  const owner = { siteId, ownerType: 'item' as const, ownerId: itemId, panelId: panel.id };
  return (
    <Screen>
      <Stack.Screen options={{ title: `${panel.name} › ${itemLabel(item)}` }} />
      <Card title={`Photos · ${photos.length}`} icon={Images}>
        <PhotoStrip photos={photos} onOpen={setView}
          onCamera={() => void fromCamera().then((f) => (f.length ? repo.addPhotos(owner, f) : []))}
          onLibrary={() => void fromLibrary().then((f) => (f.length ? repo.addPhotos(owner, f) : []))} />
      </Card>
      <Card>
        <TextField label="Name" value={item.name ?? ''} placeholder={`Item ${item.number}`} onCommit={(v) => void repo.updateItem(panel, itemId, { name: v.trim() || null })} />
        <NumberField label="Breaker" unit="A" value={item.breakerA} presets={BREAKER_PRESETS} check={amps} onCommit={(v) => void repo.updateItem(panel, itemId, { breakerA: v })} />
        <TextField label="Notes" multiline value={item.notes} onCommit={(v) => void repo.updateItem(panel, itemId, { notes: v })} />
      </Card>
      <View style={s.cardHead}>
        {prev ? <Btn icon={ChevronLeft} label={itemLabel(prev)} onPress={() => router.replace(`/sites/${siteId}/items/${prev.id}`)} /> : <View />}
        {next ? <Btn icon={ChevronRight} label={itemLabel(next)} onPress={() => router.replace(`/sites/${siteId}/items/${next.id}`)} /> : <View />}
      </View>
      <Btn label="Delete item" icon={Trash2} kind="ghost" onPress={() => confirm('Delete item?', `${itemLabel(item)} and its ${photos.length} photos disappear from every device. Its number is not reused.`, 'Delete item', () => {
        void repo.deleteItem(panel, itemId); router.back();
      })} />
      {view !== null && <Viewer photos={photos} start={view} onClose={() => setView(null)} onDelete={(p) => void repo.deletePhoto(repo.panelPath(siteId, panel.id), p.id)} />}
    </Screen>
  );
}
