import Dexie, { type Table } from 'dexie';
import { newId, type Panel, type Site } from '@renteknik/domain';
import type { BlobRow, BlobState, OutboxEntry, Store } from '@renteknik/data';

export type { BlobRow, BlobState, OutboxEntry } from '@renteknik/data';
export { panelPath, sitePath } from '@renteknik/data';

class LocalDB extends Dexie {
  meta!: Table<{ key: string; value: unknown }, string>;
  sites!: Table<Site, string>;
  panels!: Table<Panel, string>;
  outbox!: Table<OutboxEntry, number>;
  blobs!: Table<BlobRow, string>;
  constructor() {
    super('renteknik-scoping');
    this.version(1).stores({ meta: 'key' });
    this.version(2).stores({ sites: 'id', panels: 'id, siteId', outbox: '++seq, path', blobs: 'photoId, siteId, state' });
  }
}

export const local = new LocalDB();

/** The shared data layer's view of IndexedDB. */
export const store: Store = {
  tx: (fn) => local.transaction('rw', [local.sites, local.panels, local.outbox, local.blobs], fn),
  sites: { get: (id) => local.sites.get(id), put: async (d) => { await local.sites.put(d); } },
  panels: {
    get: (id) => local.panels.get(id),
    put: async (d) => { await local.panels.put(d); },
    bySite: (siteId) => local.panels.where('siteId').equals(siteId).toArray(),
  },
  outbox: {
    add: async (e) => { await local.outbox.add(e); },
    head: (n) => local.outbox.orderBy('seq').limit(n).toArray(),
    byPath: (path) => local.outbox.where('path').equals(path).sortBy('seq'),
    remove: (seqs) => local.outbox.bulkDelete(seqs),
    poison: async (seq, why) => { await local.outbox.update(seq, { poisoned: why }); },
    clearPoison: async () => { await local.outbox.toCollection().modify((e) => { delete e.poisoned; }); },
    count: async () => ({ all: await local.outbox.count(), poisoned: await local.outbox.filter((e) => !!e.poisoned).count() }),
  },
  blobs: {
    get: (id) => local.blobs.get(id),
    put: async (rows) => { await local.blobs.bulkPut(rows); },
    update: async (id, patch) => { await local.blobs.update(id, patch); },
    remove: (ids) => local.blobs.bulkDelete(ids),
    byState: (...states: BlobState[]) => local.blobs.where('state').anyOf(states).sortBy('createdAt'),
  },
};

/** Stable per-browser id; regenerated if the OS evicted storage (which is itself a signal). */
export async function deviceId(): Promise<{ id: string; fresh: boolean }> {
  const row = await local.meta.get('deviceId');
  if (row) return { id: row.value as string, fresh: false };
  const id = newId();
  await local.meta.put({ key: 'deviceId', value: id });
  return { id, fresh: true };
}
