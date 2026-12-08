import { useRef, useState } from 'react';
import { Camera, ChevronRight, Images, Layers, Plus, Trash2, Undo2, Zap } from 'lucide-react';
import { Button, Card, EmptyState, StatusChip, toast } from '../components/ui';
import { Confirm, NameSheet, NumberField, PanelTypeTag, SegmentedControl, Select, TextField } from '../components/fields';
import { PhotoStrip, PhotoTile, PhotoViewer } from '../components/photos';
import { usePanels, useSite } from '../data/hooks';
import * as repo from '../data/repo';
import { amps, STANDARD_VOLTAGES, voltage } from '@renteknik/domain';
import { itemLabel, live, type Item, type Panel, type Photo, type Site } from '@renteknik/domain';
import { href } from '../app/router';

// TODO(design): CONFIRM — amp presets
const BREAKER_PRESETS = [15, 20, 30, 40, 60, 100] as const;
const RATING_PRESETS = [100, 200, 400, 600, 800] as const;

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;
const ownPhotos = (photos: Record<string, Photo>, ownerId: string) => live(photos).filter((p) => p.ownerId === ownerId).sort(byOrder);

function useViewerState() {
  const [v, setV] = useState<{ photos: Photo[]; i: number } | null>(null);
  return { open: (photos: Photo[], i: number) => setV({ photos, i }), node: v && <PhotoViewer photos={v.photos} start={v.i} onClose={() => setV(null)} /> };
}

const NotFound = ({ what }: { what: string }) => <Card><EmptyState icon={Layers} title={`${what} not found`} text="It may have been deleted on another device." /></Card>;

function Crumbs({ site, zone, panel, here }: { site: Site; zone?: { id: string; name: string }; panel?: Panel; here: string }) {
  return (
    <nav className="crumbs" aria-label="Breadcrumb">
      <a href={href('sites', site.id)}>{site.siteName}</a>›
      {zone && <><a href={href('sites', site.id, 'zones', zone.id)}>{zone.name}</a>›</>}
      {panel && <><a href={href('sites', site.id, 'panels', panel.id)}>{panel.name}</a>›</>}
      <span>{here}</span>
    </nav>
  );
}

// ---------- zone ----------
export function ZoneScreen({ siteId, zoneId }: { siteId: string; zoneId: string }) {
  const site = useSite(siteId);
  const panels = usePanels(siteId);
  const [sheet, setSheet] = useState<'panel' | 'delete' | null>(null);
  const viewer = useViewerState();
  if (site === undefined || panels === undefined) return null;
  const zone = site?.zones[zoneId];
  if (!site || !zone || zone.deletedAt) return <NotFound what="Zone" />;
  const ps = panels.filter((p) => p.zoneId === zoneId).sort(byOrder);
  const photos = ownPhotos(site.photos, zoneId);
  return (
    <>
      <Crumbs site={site} here={zone.name} />
      <div className="head"><h1>{zone.name}</h1><Button variant="ghost" icon={Trash2} onClick={() => setSheet('delete')}>Delete zone</Button></div>
      <Card title={`Panels · ${ps.length}`} action={<Button icon={Plus} onClick={() => setSheet('panel')}>Add panel</Button>}>
        {ps.length === 0 ? <EmptyState icon={Zap} title="Add the first panel" text="Name it as it's labelled on site — MDP, LP-2A." />
          : <div className="list">{ps.map((p) => (
            <a key={p.id} className="row-link" href={href('sites', siteId, 'panels', p.id)}>
              <span className="grow"><b>{p.name}</b><span className="cap">{live(p.items).length} items{p.ratingA ? ` · ${p.ratingA} A` : ''}{p.voltageV ? ` · ${p.voltageV} V` : ''}</span></span>
              <PanelTypeTag type={p.panelType} />
              <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
            </a>
          ))}</div>}
      </Card>
      <Card title={`Zone photos · ${photos.length}`}>
        <PhotoStrip photos={photos} onOpen={(i) => viewer.open(photos, i)} onAdd={(f) => void repo.addPhotos({ siteId, ownerType: 'zone', ownerId: zoneId }, f)} />
      </Card>
      <Card><TextField label="Zone name" value={zone.name} required onCommit={(v) => void repo.updateZone(siteId, zoneId, { name: v.trim() })} /></Card>
      {sheet === 'panel' && <NameSheet title="Add panel" label="Panel name" onClose={() => setSheet(null)}
        onSave={(n) => void repo.addPanel(siteId, zoneId, n).then((p) => (location.hash = href('sites', siteId, 'panels', p.id)))} />}
      {sheet === 'delete' && <Confirm title="Delete zone?" text={`“${zone.name}”, its ${ps.length} panels and their items disappear from every device.`} action="Delete zone"
        onClose={() => setSheet(null)} onConfirm={() => { void repo.deleteZone(siteId, zoneId); location.hash = href('sites', siteId); }} />}
      {viewer.node}
    </>
  );
}

// ---------- panel: B1 capture ----------
function CaptureBar({ panel }: { panel: Panel }) {
  const cam = useRef<HTMLInputElement>(null);
  const [last, setLast] = useState<Item | null>(null);
  const [flash, setFlash] = useState(0);
  const shoot = async (files: File[]) => {
    for (const f of files) {
      const { item } = await repo.createItemFromPhoto(panel, f);
      setLast(item);
    }
    setFlash((n) => n + 1);
    navigator.vibrate?.(30);
  };
  return (
    <>
      {flash > 0 && <div key={flash} className="flash" aria-hidden />}
      <div className="capture">
        <input ref={cam} type="file" accept="image/*" capture="environment" hidden
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void shoot(f); }} />
        {last ? (
          <span className="last" role="status">
            <b>{itemLabel(last)}</b> added
            <button type="button" className="btn ghost" onClick={() => { void repo.deleteItem(panel, last.id); setLast(null); toast(`${itemLabel(last)} removed`); }}>
              <Undo2 size={18} strokeWidth={1.75} aria-hidden />Undo
            </button>
          </span>
        ) : <span className="cap">One photo = the next numbered item</span>}
        <button type="button" className="shutter" aria-label="Photo → new item" onClick={() => cam.current?.click()}><Camera aria-hidden /></button>
      </div>
    </>
  );
}

function ItemRow({ panel, item }: { panel: Panel; item: Item }) {
  const first = ownPhotos(panel.photos, item.id)[0];
  return (
    <a className="row-link" href={href('sites', panel.siteId, 'items', item.id)}>
      {first ? <PhotoTile photo={first} size="sm" /> : <span className="tile sm"><Images aria-hidden /></span>}
      <span className="grow"><b>{itemLabel(item)}</b>{item.notes && <span className="cap clip">{item.notes}</span>}</span>
      {item.breakerA ? <StatusChip tone="muted">{item.breakerA} A</StatusChip> : <StatusChip tone="warn">No breaker</StatusChip>}
      <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
    </a>
  );
}

export function PanelScreen({ siteId, panelId }: { siteId: string; panelId: string }) {
  const site = useSite(siteId);
  const panels = usePanels(siteId);
  const [del, setDel] = useState(false);
  const viewer = useViewerState();
  if (site === undefined || panels === undefined) return null;
  const panel = panels.find((p) => p.id === panelId);
  if (!site || !panel) return <NotFound what="Panel" />;
  const zone = site.zones[panel.zoneId];
  const items = live(panel.items).sort((a, b) => b.number - a.number); // newest first while capturing
  const photos = ownPhotos(panel.photos, panel.id);
  const feeders: [string, string][] = [['', 'Not set'], ['utility', 'Utility'], ...panels.filter((p) => p.id !== panel.id).sort((a, b) => a.name.localeCompare(b.name)).map((p): [string, string] => [p.id, p.name])];
  const save = (patch: Parameters<typeof repo.updatePanel>[1]) => repo.updatePanel(panel, patch).catch((e: Error) => toast(e.message));
  return (
    <>
      <Crumbs site={site} zone={zone} here={panel.name} />
      <div className="head">
        <div><h1>{panel.name}</h1><p><PanelTypeTag type={panel.panelType} /></p></div>
      </div>
      <div className="split">
        <div>
          <Card title={`Items · ${items.length}`} action={<Button icon={Plus} onClick={() => void repo.addItem(panel)}>Add without photo</Button>}>
            {items.length === 0 ? <EmptyState icon={Camera} title="Shoot the first breaker" text="Each photo creates the next item — Item 1, Item 2… Name them later." />
              : <div className="list">{items.map((i) => <ItemRow key={i.id} panel={panel} item={i} />)}</div>}
          </Card>
        </div>
        <div>
          <Card title="Panel details">
            <div className="field"><span className="label">Type</span><SegmentedControl value={panel.panelType} onChange={(t) => void save({ panelType: t })} /></div>
            <TextField label="Name" value={panel.name} required onCommit={(v) => void save({ name: v.trim() })} />
            <NumberField label="Rating" unit="A" value={panel.ratingA} presets={RATING_PRESETS} check={amps} onCommit={(v) => void save({ ratingA: v })} />
            <NumberField label="Voltage" unit="V" value={panel.voltageV} presets={STANDARD_VOLTAGES} check={voltage} onCommit={(v) => void save({ voltageV: v })} />
            <Select label="Fed from" value={panel.fedFrom ?? ''} options={feeders} onChange={(v) => void save({ fedFrom: v || null })} />
            <TextField label="Notes" multiline value={panel.notes} onCommit={(v) => void save({ notes: v })} />
          </Card>
          <Card title={`Panel photos · ${photos.length}`}>
            <PhotoStrip photos={photos} onOpen={(i) => viewer.open(photos, i)}
              onAdd={(f) => void repo.addPhotos({ siteId, ownerType: 'panel', ownerId: panel.id, panelId: panel.id }, f)} />
          </Card>
          <Button variant="ghost" icon={Trash2} onClick={() => setDel(true)}>Delete panel</Button>
        </div>
      </div>
      <CaptureBar panel={panel} />
      {del && <Confirm title="Delete panel?" text={`“${panel.name}” and its ${items.length} items disappear from every device.`} action="Delete panel" onClose={() => setDel(false)}
        onConfirm={() => { void repo.deletePanel(panel); location.hash = href('sites', siteId, 'zones', panel.zoneId); }} />}
      {viewer.node}
    </>
  );
}

// ---------- item ----------
export function ItemScreen({ siteId, itemId }: { siteId: string; itemId: string }) {
  const site = useSite(siteId);
  const panels = usePanels(siteId);
  const [del, setDel] = useState(false);
  const viewer = useViewerState();
  if (site === undefined || panels === undefined) return null;
  const panel = panels.find((p) => p.items[itemId] && !p.items[itemId]!.deletedAt);
  const item = panel?.items[itemId];
  if (!site || !panel || !item) return <NotFound what="Item" />;
  const photos = ownPhotos(panel.photos, itemId);
  const ordered = live(panel.items).sort((a, b) => a.number - b.number);
  const at = ordered.findIndex((i) => i.id === itemId);
  const prev = ordered[at - 1], next = ordered[at + 1];
  return (
    <>
      <Crumbs site={site} zone={site.zones[panel.zoneId]} panel={panel} here={itemLabel(item)} />
      <div className="head">
        <h1>{itemLabel(item)}</h1>
        <div className="acts">
          {prev && <a className="btn" href={href('sites', siteId, 'items', prev.id)}>‹ {itemLabel(prev)}</a>}
          {next && <a className="btn" href={href('sites', siteId, 'items', next.id)}>{itemLabel(next)} ›</a>}
        </div>
      </div>
      <Card title={`Photos · ${photos.length}`}>
        <PhotoStrip photos={photos} onOpen={(i) => viewer.open(photos, i)}
          onAdd={(f) => void repo.addPhotos({ siteId, ownerType: 'item', ownerId: itemId, panelId: panel.id }, f)} />
      </Card>
      <Card>
        <TextField label="Name" value={item.name ?? ''} placeholder={`Item ${item.number}`} onCommit={(v) => void repo.updateItem(panel, itemId, { name: v.trim() || null })} />
        <NumberField label="Breaker" unit="A" value={item.breakerA} presets={BREAKER_PRESETS} check={amps} onCommit={(v) => void repo.updateItem(panel, itemId, { breakerA: v })} />
        <TextField label="Notes" multiline value={item.notes} onCommit={(v) => void repo.updateItem(panel, itemId, { notes: v })} />
      </Card>
      <Button variant="ghost" icon={Trash2} onClick={() => setDel(true)}>Delete item</Button>
      {del && <Confirm title="Delete item?" text={`${itemLabel(item)} and its ${photos.length} photos disappear from every device. Its number is not reused.`} action="Delete item"
        onClose={() => setDel(false)} onConfirm={() => { void repo.deleteItem(panel, itemId); location.hash = href('sites', siteId, 'panels', panel.id); }} />}
      {viewer.node}
    </>
  );
}

/** Back-chevron target for the phone bar (needs data, so it lives here, not in the router). */
export function useBackHref(r: { name: string; siteId?: string; panelId?: string; itemId?: string }): string | null {
  const panels = usePanels(r.siteId ?? '');
  if (r.name === 'panel') { const p = panels?.find((x) => x.id === r.panelId); return p ? href('sites', p.siteId, 'zones', p.zoneId) : null; }
  if (r.name === 'item') { const p = panels?.find((x) => x.items[r.itemId!]); return p ? href('sites', p.siteId, 'panels', p.id) : null; }
  return null;
}
