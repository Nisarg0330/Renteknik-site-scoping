import { useLiveQuery } from 'dexie-react-hooks';
import { extOf, type FileRef, type ImportPlan } from '../domain/importPlan';
import type { Item, Panel, Photo, Site, SiteDocument, Zone } from '../domain/types';
import { local, panelPath, sitePath, type BlobRow } from './local';
import { DOC_TYPES, hooks, meta } from './repo';

// Commit (TRD import/commit.ts): every record in one transaction; photo/document
// bytes stay in the source folder as 'pending' rows and are fed into the normal
// upload queue a few at a time. The source folder is only ever read (E6).

const IN_FLIGHT = 10; // originals copied into IndexedDB at once
const MIME: Record<string, string> = { ...DOC_TYPES, heic: 'image/heic', heif: 'image/heif' };
const files = new Map<string, File>(); // relative path → File, for this tab session only

export const relPath = (f: File & { relPath?: string }) => f.relPath ?? f.webkitRelativePath ?? f.name;

export async function commitImport(plan: ImportPlan<File>): Promise<Site> {
  const site: Site = {
    ...meta(), clientName: plan.siteName, siteName: plan.siteName, address: null, notes: '', source: 'import', importedFrom: plan.folderName,
    status: 'scoping', lastExportedAt: null, zones: {}, photos: {}, docs: {},
  };
  const panels: Panel[] = [];
  const blobs: BlobRow[] = [];
  let seq = Date.now();
  const queue = (rec: { id: string; mime: string }, docPath: string, f: FileRef<File>, kind: 'photo' | 'doc') =>
    blobs.push({
      photoId: rec.id, siteId: site.id, docPath, original: null, preview: null, mime: rec.mime, state: 'pending', attempts: 0, nextAt: 0,
      error: null, createdAt: seq++, syncedAt: null, kind, sourcePath: f.path.join('/'), size: f.size,
    });
  const photo = (f: FileRef<File>, ownerType: Photo['ownerType'], ownerId: string, order: number): Photo => ({
    ...meta(), ownerType, ownerId, order, assetId: null, previewAssetId: null, mime: f.file.type || MIME[extOf(f.path.at(-1)!)] || 'image/jpeg',
    bytes: f.size, width: 0, height: 0, sha256: '', takenAt: new Date(f.file.lastModified || Date.now()).toISOString(), originalFilename: f.path.at(-1)!, caption: null,
  });

  plan.zones.forEach((pz, zi) => {
    const zone: Zone = { ...meta(), name: pz.name, order: zi, notes: '' };
    site.zones[zone.id] = zone;
    pz.photos.forEach((f, k) => { const p = photo(f, 'zone', zone.id, k + 1); site.photos[p.id] = p; queue(p, sitePath(site.id), f, 'photo'); });
    pz.panels.forEach((pp, pi) => {
      const panel: Panel = {
        ...meta(), siteId: site.id, zoneId: zone.id, name: pp.name, order: pi, panelType: 'unset', ratingA: null, voltageV: null, fedFrom: null, notes: '', items: {}, photos: {},
      };
      const path = panelPath(site.id, panel.id);
      pp.photos.forEach((f, k) => { const p = photo(f, 'panel', panel.id, k + 1); panel.photos[p.id] = p; queue(p, path, f, 'photo'); });
      pp.items.forEach((pi2, n) => {
        const item: Item = { ...meta(), number: n + 1, name: pi2.name, order: n + 1, breakerA: null, notes: '' };
        panel.items[item.id] = item;
        pi2.photos.forEach((f, k) => { const p = photo(f, 'item', item.id, k + 1); panel.photos[p.id] = p; queue(p, path, f, 'photo'); });
      });
      panels.push(panel);
    });
  });
  for (const f of plan.documents) {
    const d: SiteDocument = { ...meta(), filename: f.path.at(-1)!, mime: MIME[extOf(f.path.at(-1)!)] ?? 'application/pdf', bytes: f.size, assetId: null, sourcePath: f.path.join('/') };
    site.docs[d.id] = d;
    queue(d, sitePath(site.id), f, 'doc');
  }

  await local.transaction('rw', [local.sites, local.panels, local.outbox, local.blobs], async () => {
    await local.sites.put(site);
    await local.panels.bulkPut(panels);
    await local.outbox.bulkAdd([
      { path: sitePath(site.id), op: 'set', data: site as unknown as Record<string, unknown> },
      ...panels.map((p) => ({ path: panelPath(site.id, p.id), op: 'set' as const, data: p as unknown as Record<string, unknown> })),
    ]);
    await local.blobs.bulkPut(blobs);
  });
  attach([...plan.zones.flatMap((z) => [...z.photos, ...z.panels.flatMap((p) => [...p.photos, ...p.items.flatMap((i) => i.photos)])]), ...plan.documents].map((f) => f.file));
  hooks.afterWrite();
  return site;
}

/** Makes a folder's files available to the queue (on commit, or re-selected after a reload). Returns how many pending rows it matches. */
export async function attach(list: File[]): Promise<number> {
  for (const f of list) files.set(relPath(f), f);
  const pending = await local.blobs.where('state').equals('pending').toArray();
  hooks.afterWrite();
  return pending.filter((r) => files.get(r.sourcePath!)?.size === r.size).length;
}

/** Called by the sync loop: moves up to IN_FLIGHT pending rows into the queue. Returns how many it fed. */
export async function feed(): Promise<number> {
  if (!files.size) return 0;
  const busy = await local.blobs.where('state').anyOf('local', 'waiting', 'uploading').filter((r) => !!r.sourcePath && !!r.original).count();
  let room = IN_FLIGHT - busy;
  if (room <= 0) return 0;
  const pending = await local.blobs.where('state').equals('pending').sortBy('createdAt');
  let fed = 0;
  for (const r of pending) {
    if (fed >= room) break;
    const f = files.get(r.sourcePath!);
    if (!f || f.size !== r.size) continue;
    await local.blobs.update(r.photoId, { original: f.slice(0, f.size, f.type || r.mime), state: r.kind === 'doc' ? 'waiting' : 'local' });
    fed++;
  }
  return fed;
}

/** Import progress per site (pending + in queue vs. done). */
export function useImportProgress() {
  return useLiveQuery(async () => {
    const rows = await local.blobs.filter((r) => !!r.sourcePath).toArray();
    const bySite = new Map<string, { total: number; done: number; pending: number; failed: number }>();
    for (const r of rows) {
      const s = bySite.get(r.siteId) ?? bySite.set(r.siteId, { total: 0, done: 0, pending: 0, failed: 0 }).get(r.siteId)!;
      s.total++;
      if (r.state === 'synced') s.done++;
      if (r.state === 'pending') s.pending++;
      if (r.state === 'failed') s.failed++;
    }
    return { bySite, attached: files.size };
  }, [], { bySite: new Map(), attached: 0 });
}
