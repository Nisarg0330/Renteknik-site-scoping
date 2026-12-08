// The phone's device database: the shared Store interface on expo-sqlite, plus a change feed for screens.
// Records are JSON in one column; only the fields we query on get their own column.
import type { BlobRow, BlobState, OutboxEntry, Store } from '@renteknik/data';
import type { Panel, Site } from '@renteknik/domain';
import { openDatabaseSync } from 'expo-sqlite';

const db = openDatabaseSync('renteknik.db');
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS meta   (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sites  (id TEXT PRIMARY KEY, json TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS panels (id TEXT PRIMARY KEY, site_id TEXT NOT NULL, json TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS panels_site ON panels (site_id);
  CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, path TEXT NOT NULL, json TEXT NOT NULL, poisoned TEXT);
  CREATE INDEX IF NOT EXISTS outbox_path ON outbox (path);
  CREATE TABLE IF NOT EXISTS blobs  (photo_id TEXT PRIMARY KEY, site_id TEXT NOT NULL, state TEXT NOT NULL, created_at INTEGER NOT NULL, json TEXT NOT NULL);
  CREATE INDEX IF NOT EXISTS blobs_state ON blobs (state);
`);

// ---------- change feed (screens re-query after any write) ----------
const listeners = new Set<() => void>();
let pending = false;
export function changed() {
  if (pending) return;
  pending = true;
  queueMicrotask(() => { pending = false; listeners.forEach((l) => l()); });
}
export const onChange = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

// ---------- transactions ----------
// ponytail: one transaction at a time (a JS queue). Plain reads/writes outside tx() can still
// land inside a running transaction; fine because they are single-row and idempotent.
// The shared data layer never nests tx() calls.
let queue: Promise<unknown> = Promise.resolve();
async function tx<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(async () => {
    let out!: T;
    await db.withTransactionAsync(async () => { out = await fn(); });
    changed();
    return out;
  });
  queue = run.catch(() => {});
  return run;
}

const parse = <T,>(rows: { json: string }[]) => rows.map((r) => JSON.parse(r.json) as T);
const one = async <T,>(sql: string, ...args: (string | number)[]) => {
  const r = await db.getFirstAsync<{ json: string }>(sql, ...args);
  return r ? (JSON.parse(r.json) as T) : undefined;
};
const write = async (sql: string, ...args: (string | number | null)[]) => { await db.runAsync(sql, ...args); changed(); };
const qs = (n: number) => Array(n).fill('?').join(',');

type Outbox = { seq: number; path: string; json: string; poisoned: string | null };
const toEntry = (r: Outbox): OutboxEntry => ({ seq: r.seq, path: r.path, ...(JSON.parse(r.json) as Pick<OutboxEntry, 'op' | 'data'>), ...(r.poisoned ? { poisoned: r.poisoned } : {}) });

export const store: Store = {
  tx,
  sites: {
    get: (id) => one<Site>('SELECT json FROM sites WHERE id = ?', id),
    put: (d) => write('INSERT OR REPLACE INTO sites (id, json) VALUES (?, ?)', d.id, JSON.stringify(d)),
  },
  panels: {
    get: (id) => one<Panel>('SELECT json FROM panels WHERE id = ?', id),
    put: (d) => write('INSERT OR REPLACE INTO panels (id, site_id, json) VALUES (?, ?, ?)', d.id, d.siteId, JSON.stringify(d)),
    bySite: async (siteId) => parse<Panel>(await db.getAllAsync('SELECT json FROM panels WHERE site_id = ?', siteId)),
  },
  outbox: {
    add: (e) => write('INSERT INTO outbox (path, json) VALUES (?, ?)', e.path, JSON.stringify({ op: e.op, data: e.data })),
    head: async (n) => (await db.getAllAsync<Outbox>('SELECT * FROM outbox ORDER BY seq LIMIT ?', n)).map(toEntry),
    byPath: async (path) => (await db.getAllAsync<Outbox>('SELECT * FROM outbox WHERE path = ? ORDER BY seq', path)).map(toEntry),
    remove: async (seqs) => { if (seqs.length) await write(`DELETE FROM outbox WHERE seq IN (${qs(seqs.length)})`, ...seqs); },
    poison: (seq, why) => write('UPDATE outbox SET poisoned = ? WHERE seq = ?', why, seq),
    clearPoison: () => write('UPDATE outbox SET poisoned = NULL'),
    count: async () => {
      const r = await db.getFirstAsync<{ all: number; poisoned: number }>('SELECT COUNT(*) AS "all", COUNT(poisoned) AS poisoned FROM outbox');
      return { all: r?.all ?? 0, poisoned: r?.poisoned ?? 0 };
    },
  },
  blobs: {
    get: (id) => one<BlobRow>('SELECT json FROM blobs WHERE photo_id = ?', id),
    put: async (rows) => {
      for (const r of rows) await db.runAsync('INSERT OR REPLACE INTO blobs (photo_id, site_id, state, created_at, json) VALUES (?, ?, ?, ?, ?)', r.photoId, r.siteId, r.state, r.createdAt, JSON.stringify(r));
      changed();
    },
    update: async (id, patch) => {
      const cur = await one<BlobRow>('SELECT json FROM blobs WHERE photo_id = ?', id);
      if (!cur) return;
      const next = { ...cur, ...patch };
      await write('UPDATE blobs SET state = ?, json = ? WHERE photo_id = ?', next.state, JSON.stringify(next), id);
    },
    remove: async (ids) => { if (ids.length) await write(`DELETE FROM blobs WHERE photo_id IN (${qs(ids.length)})`, ...ids); },
    byState: async (...states: BlobState[]) => parse<BlobRow>(await db.getAllAsync(`SELECT json FROM blobs WHERE state IN (${qs(states.length)}) ORDER BY created_at`, ...states)),
  },
};

// ---------- screen queries ----------
export const q = {
  sites: async () => parse<Site>(await db.getAllAsync('SELECT json FROM sites')),
  site: (id: string) => store.sites.get(id),
  panels: (siteId: string) => store.panels.bySite(siteId),
  panel: (id: string) => store.panels.get(id),
  blob: (id: string) => store.blobs.get(id),
  unsynced: async (siteId?: string) =>
    (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM blobs WHERE state != 'synced'${siteId ? ' AND site_id = ?' : ''}`, ...(siteId ? [siteId] : [])))?.n ?? 0,
};

/** Signing out wipes this phone's copy (the next person starts clean). */
export async function wipe() {
  await db.execAsync('DELETE FROM sites; DELETE FROM panels; DELETE FROM outbox; DELETE FROM blobs; DELETE FROM meta;');
  changed();
}
