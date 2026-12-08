import { Images, Layers, Plus, Trash2 } from 'lucide-react-native';
import { live } from '@renteknik/domain';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import * as repo from '../../../../data';
import { q, useQuery } from '../../../../data';
import { fromCamera, fromLibrary } from '../../../../pick';
import { Btn, Card, confirm, typeColour, useTheme, Empty, NameSheet, PhotoStrip, Row, Screen, TextField, TypeTag, Viewer } from '../../../../ui';
import { byOrder, ownPhotos } from '../../../../photos';

export default function ZoneScreen() {
  const { c } = useTheme();
  const { siteId, zoneId } = useLocalSearchParams<{ siteId: string; zoneId: string }>();
  const site = useQuery(() => q.site(siteId), [siteId]);
  const panels = useQuery(async () => (await q.panels(siteId)).filter((p) => !p.deletedAt), [siteId]);
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState<number | null>(null);
  if (site === undefined || panels === undefined) return null;
  const zone = site?.zones[zoneId];
  if (!site || !zone || zone.deletedAt) return <Screen><Card><Empty title="Zone not found" text="It may have been deleted on another device." /></Card></Screen>;
  const ps = panels.filter((p) => p.zoneId === zoneId).sort(byOrder);
  const photos = ownPhotos(site.photos, zoneId);
  const owner = { siteId, ownerType: 'zone' as const, ownerId: zoneId };
  return (
    <Screen>
      <Stack.Screen options={{ title: zone.name }} />
      <Card title={`Panels · ${ps.length}`} icon={Layers} action={<Btn label="Add panel" icon={Plus} onPress={() => setAdding(true)} />}>
        {ps.length === 0 ? <Empty title="Add the first panel" text="Name it as it's labelled on site — MDP, LP-2A." />
          : ps.map((p) => <Row key={p.id} href={`/sites/${siteId}/panels/${p.id}`} icon={Layers} tint={typeColour(c, p.panelType)} title={p.name} right={<TypeTag type={p.panelType} />}
            sub={`${live(p.items).length} items${p.ratingA ? ` · ${p.ratingA} A` : ''}${p.voltageV ? ` · ${p.voltageV} V` : ''}`} />)}
      </Card>
      <Card title={`Zone photos · ${photos.length}`} icon={Images}>
        <PhotoStrip photos={photos} onOpen={setView}
          onCamera={() => void fromCamera().then((f) => (f.length ? repo.addPhotos(owner, f) : []))}
          onLibrary={() => void fromLibrary().then((f) => (f.length ? repo.addPhotos(owner, f) : []))} />
      </Card>
      <Card><TextField label="Zone name" value={zone.name} required onCommit={(v) => void repo.updateZone(siteId, zoneId, { name: v.trim() })} /></Card>
      <Btn label="Delete zone" icon={Trash2} kind="ghost" onPress={() => confirm('Delete zone?', `“${zone.name}”, its ${ps.length} panels and their items disappear from every device.`, 'Delete zone', () => {
        void repo.deleteZone(siteId, zoneId); router.back();
      })} />
      <NameSheet visible={adding} title="Add panel" label="Panel name" onClose={() => setAdding(false)}
        onSave={(n) => void repo.addPanel(siteId, zoneId, n).then((p) => router.push(`/sites/${siteId}/panels/${p.id}`))} />
      {view !== null && <Viewer photos={photos} start={view} onClose={() => setView(null)} onDelete={(p) => void repo.deletePhoto(repo.sitePath(siteId), p.id)} />}
    </Screen>
  );
}
