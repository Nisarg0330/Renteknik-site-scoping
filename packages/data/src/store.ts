import type { Panel, Site } from '@renteknik/domain';
import type { Bytes } from './platform';

/** One pending write to a platform document, replayed in seq order. */
export interface OutboxEntry {
  seq?: number;
  path: string; // 'sites/{id}' or 'sites/{id}/panels/{id}'
  op: 'set' | 'update';
  data: Record<string, unknown>;
  poisoned?: string; // rejected by the server; shown under Sync issues
}

// pending = imported, bytes still in the source folder (fed in by the web importer)
export type BlobState = 'pending' | 'local' | 'waiting' | 'uploading' | 'synced' | 'failed';

/** Photo bytes on this device. The photo record itself lives in its site/panel doc. */
export interface BlobRow {
  photoId: string;
  siteId: string;
  docPath: string; // doc that holds the photo record
  original: Bytes | null; // evicted 7 days after sync
  preview: Bytes | null;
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

/** A new photo or file: a web File, or a file on the phone. Kept as the BlobRow original. */
export type Shot = Bytes & { size: number; type: string; name?: string; lastModified?: number };

/** The device database. Web: Dexie (IndexedDB). Phone: expo-sqlite. */
export interface Store {
  /** Everything inside runs as one transaction: all or nothing. */
  tx<T>(fn: () => Promise<T>): Promise<T>;
  sites: { get(id: string): Promise<Site | undefined>; put(d: Site): Promise<void> };
  panels: { get(id: string): Promise<Panel | undefined>; put(d: Panel): Promise<void>; bySite(siteId: string): Promise<Panel[]> };
  outbox: {
    add(e: OutboxEntry): Promise<void>;
    /** Oldest first, poisoned included. */
    head(n: number): Promise<OutboxEntry[]>;
    byPath(path: string): Promise<OutboxEntry[]>;
    remove(seqs: number[]): Promise<void>;
    poison(seq: number, why: string): Promise<void>;
    clearPoison(): Promise<void>;
    count(): Promise<{ all: number; poisoned: number }>;
  };
  blobs: {
    get(id: string): Promise<BlobRow | undefined>;
    put(rows: BlobRow[]): Promise<void>;
    update(id: string, patch: Partial<BlobRow>): Promise<void>;
    remove(ids: string[]): Promise<void>;
    /** Oldest first (createdAt). */
    byState(...states: BlobState[]): Promise<BlobRow[]>;
  };
}
