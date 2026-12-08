import { deepMerge, feeder, live, newId, nextItemNumber, type Item, type Meta, type OwnerType, type Panel, type Photo, type Site, type SiteDocument, type Zone } from '@renteknik/domain';
import type { Assets } from './platform';
import type { BlobRow, Shot, Store } from './store';

// The only way the UI changes data. Each call = one local transaction that
// updates the device mirror AND appends the outbox entry the sync engine sends.

export const hooks = { actor: 'unknown', afterWrite: () => {} };

/** Each app plugs in its device store (and, for documents, the platform's file storage). */
export const cfg: { store: Store; assets: () => Promise<Assets | null> } = {
  get store(): Store { throw new Error('@renteknik/data: call configure() first'); },
  assets: async () => null,
};
export function configure(c: { store: Store; assets?: () => Promise<Assets | null> }) {
  Object.defineProperty(cfg, 'store', { value: c.store, writable: true });
  if (c.assets) cfg.assets = c.assets;
}

export const sitePath = (siteId: string) => `sites/${siteId}`;
export const panelPath = (siteId: string, panelId: string) => `sites/${siteId}/panels/${panelId}`;

const nowIso = () => new Date().toISOString();
export const meta = (id = newId()): Meta => ({ id, createdAt: nowIso(), updatedAt: nowIso(), createdBy: hooks.actor, updatedBy: hooks.actor, deletedAt: null });
export const touch = () => ({ updatedAt: nowIso(), updatedBy: hooks.actor });

type Doc = Record<string, unknown>;
const tableFor = (path: string) => (path.includes('/panels/') ? cfg.store.panels : cfg.store.sites) as unknown as { get(id: string): Promise<Doc | undefined>; put(d: Doc): Promise<void> };

async function write(path: string, op: 'set' | 'update', data: Doc, extra?: () => Promise<unknown>) {
  await cfg.store.tx(async () => {
    const t = tableFor(path);
    const id = path.split('/').pop()!;
    const prev = await t.get(id);
    await t.put(op === 'set' ? data : deepMerge(prev ?? { id }, data));
    await cfg.store.outbox.add({ path, op, data });
    await extra?.();
  });
  hooks.afterWrite();
}

// ---------- sites & zones ----------
export async function createSite(input: { clientName: string; siteName: string; address: string; notes: string }) {
  const site: Site = {
    ...meta(), clientName: input.clientName.trim(), siteName: input.siteName.trim(), address: input.address.trim() || null,
    notes: input.notes, source: 'app', importedFrom: null, status: 'scoping', lastExportedAt: null, zones: {}, photos: {}, docs: {},
  };
  await write(sitePath(site.id), 'set', site as unknown as Doc);
  return site;
}
export const updateSite = (id: string, patch: Partial<Pick<Site, 'clientName' | 'siteName' | 'address' | 'notes' | 'status' | 'lastExportedAt'>>) =>
  write(sitePath(id), 'update', { ...patch, ...touch() });
export const deleteSite = (id: string) => write(sitePath(id), 'update', { deletedAt: nowIso(), ...touch() });
export const restoreSite = (id: string) => write(sitePath(id), 'update', { deletedAt: null, ...touch() });

export async function addZone(siteId: string, name: string) {
  const site = await cfg.store.sites.get(siteId);
  const zone: Zone = { ...meta(), name: name.trim(), order: Object.keys(site?.zones ?? {}).length, notes: '' };
  await write(sitePath(siteId), 'update', { zones: { [zone.id]: zone }, ...touch() });
  return zone;
}
export const updateZone = (siteId: string, zoneId: string, patch: Partial<Pick<Zone, 'name' | 'notes' | 'order'>>) =>
  write(sitePath(siteId), 'update', { zones: { [zoneId]: { ...patch, ...touch() } }, ...touch() });
export async function deleteZone(siteId: string, zoneId: string) {
  const at = nowIso();
  await write(sitePath(siteId), 'update', { zones: { [zoneId]: { deletedAt: at, ...touch() } }, ...touch() });
  const panels = await cfg.store.panels.bySite(siteId);
  for (const p of panels.filter((p) => p.zoneId === zoneId && !p.deletedAt)) await deletePanel(p);
}

// ---------- panels & items ----------
export async function addPanel(siteId: string, zoneId: string, name: string) {
  const siblings = (await cfg.store.panels.bySite(siteId)).filter((p) => p.zoneId === zoneId);
  const panel: Panel = {
    ...meta(), siteId, zoneId, name: name.trim(), order: siblings.length, panelType: 'unset',
    ratingA: null, voltageV: null, fedFrom: null, notes: '', items: {}, photos: {},
  };
  await write(panelPath(siteId, panel.id), 'set', panel as unknown as Doc);
  return panel;
}

/** Throws with a user-facing message when fedFrom would loop or point nowhere. */
export async function updatePanel(p: Panel, patch: Partial<Pick<Panel, 'name' | 'panelType' | 'ratingA' | 'voltageV' | 'fedFrom' | 'notes'>>) {
  if ('fedFrom' in patch) {
    const c = feeder(await cfg.store.panels.bySite(p.siteId), p.id, patch.fedFrom ?? null);
    if (!c.ok) throw new Error(c.error);
  }
  await write(panelPath(p.siteId, p.id), 'update', { ...patch, ...touch() });
}
export const deletePanel = (p: Panel) => write(panelPath(p.siteId, p.id), 'update', { deletedAt: nowIso(), ...touch() });

export async function addItem(p: Panel, name: string | null = null) {
  const fresh = (await cfg.store.panels.get(p.id)) ?? p;
  const number = nextItemNumber(fresh.items);
  const item: Item = { ...meta(), number, name, order: number, breakerA: null, notes: '' };
  await write(panelPath(p.siteId, p.id), 'update', { items: { [item.id]: item }, ...touch() });
  return item;
}
export const updateItem = (p: Panel, itemId: string, patch: Partial<Pick<Item, 'name' | 'breakerA' | 'notes'>>) =>
  write(panelPath(p.siteId, p.id), 'update', { items: { [itemId]: { ...patch, ...touch() } }, ...touch() });

/** Soft-deletes the item and its photos; photos not yet uploaded are dropped from the queue. */
export async function deleteItem(p: Panel, itemId: string) {
  const fresh = (await cfg.store.panels.get(p.id)) ?? p;
  const photos = live(fresh.photos).filter((ph) => ph.ownerId === itemId);
  const at = nowIso();
  await write(
    panelPath(p.siteId, p.id), 'update',
    { items: { [itemId]: { deletedAt: at, ...touch() } }, photos: Object.fromEntries(photos.map((ph) => [ph.id, { deletedAt: at }])), ...touch() },
    () => dropUnsent(photos.map((ph) => ph.id)),
  );
}

// ---------- photos ----------
export interface PhotoOwner { siteId: string; ownerType: OwnerType; ownerId: string; panelId?: string }
const ownerDoc = (o: PhotoOwner) => (o.ownerType === 'zone' ? sitePath(o.siteId) : panelPath(o.siteId, o.panelId!));

function photoRecord(o: PhotoOwner, file: Shot, order: number): Photo {
  return {
    ...meta(), ownerType: o.ownerType, ownerId: o.ownerId, order, assetId: null, previewAssetId: null,
    mime: file.type || 'image/jpeg', bytes: file.size, width: 0, height: 0, sha256: '',
    takenAt: new Date(file.lastModified || Date.now()).toISOString(), originalFilename: file.name || null, caption: null,
  };
}
const blobRow = (ph: Photo, siteId: string, docPath: string, file: Shot): BlobRow => ({
  photoId: ph.id, siteId, docPath, original: file, preview: null, mime: ph.mime, state: 'local',
  attempts: 0, nextAt: 0, error: null, createdAt: Date.now(), syncedAt: null,
});

/** B2: add photos to a zone, panel or item. Originals are on the device before this resolves. */
export async function addPhotos(o: PhotoOwner, files: Shot[]) {
  const docPath = ownerDoc(o);
  const doc = (o.ownerType === 'zone' ? await cfg.store.sites.get(o.siteId) : await cfg.store.panels.get(o.panelId!)) as Site | Panel | undefined;
  const start = live(doc?.photos ?? {}).filter((p) => p.ownerId === o.ownerId).length;
  const recs = files.map((f, i) => photoRecord(o, f, start + i + 1));
  await write(docPath, 'update', { photos: Object.fromEntries(recs.map((r) => [r.id, r])), ...touch() }, () =>
    cfg.store.blobs.put(recs.map((r, i) => blobRow(r, o.siteId, docPath, files[i]!))),
  );
  return recs;
}

/** B1: one shot = the next numbered item with that photo, in one transaction. */
export async function createItemFromPhoto(p: Panel, file: Shot) {
  const fresh = (await cfg.store.panels.get(p.id)) ?? p;
  const number = nextItemNumber(fresh.items);
  const item: Item = { ...meta(), number, name: null, order: number, breakerA: null, notes: '' };
  const ph = photoRecord({ siteId: p.siteId, ownerType: 'item', ownerId: item.id, panelId: p.id }, file, 1);
  const path = panelPath(p.siteId, p.id);
  await write(path, 'update', { items: { [item.id]: item }, photos: { [ph.id]: ph }, ...touch() }, () => cfg.store.blobs.put([blobRow(ph, p.siteId, path, file)]));
  return { item, photo: ph };
}

export async function deletePhoto(docPath: string, photoId: string) {
  await write(docPath, 'update', { photos: { [photoId]: { deletedAt: nowIso() } }, ...touch() }, () => dropUnsent([photoId]));
}

/** Called by the photo pipeline once previews/hash exist, and by sync once uploaded. */
export const patchPhoto = (docPath: string, photoId: string, patch: Partial<Photo>) =>
  write(docPath, 'update', { photos: { [photoId]: patch } });

async function dropUnsent(ids: string[]) {
  const rows = await Promise.all(ids.map((id) => cfg.store.blobs.get(id)));
  await cfg.store.blobs.remove(rows.filter((r) => r && r.state !== 'synced').map((r) => r!.photoId));
}

// ---------- site documents (G1) ----------
// Uploaded straight away (needs a connection); the platform stores PDFs, images, CSV and text only.
export const DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', csv: 'text/csv', txt: 'text/plain', json: 'application/json',
};
export const DOC_MAX = 20 * 1024 * 1024;

export async function addDocument(siteId: string, file: Shot & { name: string }) {
  const type = DOC_TYPES[file.name.split('.').pop()?.toLowerCase() ?? ''];
  if (!type) throw new Error(`${file.name}: this file type can't be stored here. PDFs and images only — keep Excel and Word files in SharePoint.`);
  if (file.size > DOC_MAX) throw new Error(`${file.name} is over 20 MB.`);
  const assets = await cfg.assets();
  if (!assets) throw new Error('Connect to upload documents.');
  const up = await assets.upload(file, { type });
  const doc: SiteDocument = { ...meta(), filename: file.name, mime: type, bytes: file.size, assetId: up.id, sourcePath: null };
  await write(sitePath(siteId), 'update', { docs: { [doc.id]: doc }, ...touch() });
  return doc;
}
export const deleteDocument = (siteId: string, docId: string) =>
  write(sitePath(siteId), 'update', { docs: { [docId]: { deletedAt: nowIso(), ...touch() } }, ...touch() });

/** Called by sync once an imported document's bytes are uploaded. */
export const patchDoc = (siteId: string, docId: string, patch: Partial<SiteDocument>) =>
  write(sitePath(siteId), 'update', { docs: { [docId]: patch } });
