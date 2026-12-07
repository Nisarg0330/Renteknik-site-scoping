import Dexie, { type Table } from 'dexie';
import { newId } from '../domain/ids';
import type { Panel, Site } from '../domain/types';

/** One pending write to a platform document, replayed in seq order. */
export interface OutboxEntry {
  seq?: number;
  path: string; // 'sites/{id}' or 'sites/{id}/panels/{id}'
  op: 'set' | 'update';
  data: Record<string, unknown>;
  poisoned?: string; // rejected by the server; shown under Sync issues
}

// pending = imported, bytes still in the source folder (fed in by the importer)
export type BlobState = 'pending' | 'local' | 'waiting' | 'uploading' | 'synced' | 'failed';

/** Photo bytes on this device. The photo record itself lives in its site/panel doc. */
export interface BlobRow {
  photoId: string;
  siteId: string;
  docPath: string; // doc that holds the photo record
  original: Blob | null; // evicted 7 days after sync
  preview: Blob | null;
  mime: string;
  state: BlobState;
  attempts: number;
  nextAt: number;
  error: string | null;
  createdAt: number;
  syncedAt: number | null;
  previewAssetId?: string;
  kind?: 'photo' | 'doc';
  sourcePath?: string; // imported: relative path in the source folder
  size?: number;
}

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

export const sitePath = (siteId: string) => `sites/${siteId}`;
export const panelPath = (siteId: string, panelId: string) => `sites/${siteId}/panels/${panelId}`;

/** Stable per-browser id; regenerated if the OS evicted storage (which is itself a signal). */
export async function deviceId(): Promise<{ id: string; fresh: boolean }> {
  const row = await local.meta.get('deviceId');
  if (row) return { id: row.value as string, fresh: false };
  const id = newId();
  await local.meta.put({ key: 'deviceId', value: id });
  return { id, fresh: true };
}
