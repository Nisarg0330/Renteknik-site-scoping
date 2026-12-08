import { useSyncExternalStore } from 'react';
import { coalesce, rebase } from '@renteknik/domain';
import type { Assets, Bytes, DB, Unsub } from './platform';
import { cfg, hooks, patchDoc, patchPhoto } from './repo';
import type { BlobRow } from './store';

// Sync engine (TRD "Sync protocol", reshaped by docs/spike-results.md):
// push outbox → process photos → upload previews → upload originals; remote
// changes arrive through live subscriptions and are rebased over unsent writes.

export type PhotoResult = { ok: true; sha256: string; width: number; height: number; preview: Bytes } | { ok: false; error: string };

/** What differs between the browser and the phone. */
export interface SyncEnv {
  online(): boolean;
  /** Calls back on connectivity changes. */
  onOnline(cb: (online: boolean) => void): void;
  /** App back in the foreground / tab visible again. */
  onResume(cb: () => void): void;
  foreground(): boolean;
  /** SHA-256 of the original + a ~400 px JPEG preview. Must never hang. */
  processPhoto(original: Bytes): Promise<PhotoResult>;
  /** HEIC → JPEG where the device can produce HEIC (web). */
  toJpeg?(b: Bytes): Promise<Bytes | null>;
  /** Web folder import: feeds pending originals into the queue; returns how many. */
  feed?(): Promise<number>;
  persist?(): void;
}

const UPLOADABLE: Record<string, string> = { 'image/jpeg': 'image/jpeg', 'image/jpg': 'image/jpeg', 'image/png': 'image/png', 'image/webp': 'image/webp', 'image/gif': 'image/gif' };
const MAX_ATTEMPTS = 8;
const EVICT_AFTER = 7 * 86400_000;
const MAX_SITE_SUBS = 60; // ponytail: claude.ai caps 64 live subscriptions per view; page panels per site past 60 sites
const PERMANENT = new Set(['too_large', 'unsupported_type', 'invalid_request', 'not_granted']);

type Engine = { online: boolean; connected: boolean | null; canUpload: boolean; lastPullAt: number | null; lastError: string | null };
let state: Engine = { online: true, connected: null, canUpload: false, lastPullAt: null, lastError: null };
const listeners = new Set<() => void>();
const set = (p: Partial<Engine>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };

let env: SyncEnv;
let db: DB | null = null;
let assets: Assets | null = null;
let running = false, again = false, started = false, fed = 0;
let debounce: ReturnType<typeof setTimeout> | undefined;
const store = () => cfg.store;

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej({ code: 'timeout', message: `No answer in ${ms / 1000} s` }), ms))]);
const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'unavailable';

export function kick(delay = 1000) {
  clearTimeout(debounce);
  debounce = setTimeout(() => void syncOnce(), delay);
}

export async function syncOnce() {
  if (!env) return;
  if (running) { again = true; return; }
  running = true;
  try {
    fed = (await env.feed?.()) ?? 0;
    await processPhotos(); // works offline: previews are local
    if (!env.online() || !db) return;
    await pushOutbox();
    if (assets) {
      await drainBlobs('preview');
      await drainBlobs('original');
      await pushOutbox(); // the assetId patches just queued
    }
    await evictOld();
    set({ lastError: null });
  } catch (e) {
    set({ lastError: (e as { message?: string })?.message ?? String(e) });
  } finally {
    running = false;
    if (again || fed) { again = false; kick(fed ? 0 : 1000); }
  }
}

// ---------- push ----------
async function pushOutbox() {
  for (;;) {
    const entries = (await store().outbox.head(50)).filter((e) => !e.poisoned);
    if (!entries.length) return;
    for (const g of coalesce(entries)) {
      const ref = db!.doc(g.path);
      try {
        await withTimeout(g.op === 'set' ? ref.set(g.data) : ref.update(g.data), 20_000);
        await store().outbox.remove(g.ids.map((e) => e.seq!));
      } catch (e) {
        if (!['invalid_argument', 'permission_denied'].includes(codeOf(e))) throw e; // network / platform: retry next round
        for (const x of g.ids) await store().outbox.poison(x.seq!, (e as { message?: string }).message ?? 'Rejected by server');
      }
    }
  }
}

// ---------- photos ----------
/** One photo at a time (memory); each moves local → waiting. */
async function processPhotos() {
  for (;;) {
    const row = (await store().blobs.byState('local'))[0];
    if (!row) return;
    if (!row.original || row.kind === 'doc') { await store().blobs.update(row.photoId, { state: 'waiting' }); continue; }
    if (/hei[cf]/i.test(row.mime) && env.toJpeg) {
      const jpg = await env.toJpeg(row.original);
      if (jpg) {
        await store().blobs.update(row.photoId, { original: jpg, mime: 'image/jpeg' });
        await patchPhoto(row.docPath, row.photoId, { mime: 'image/jpeg', bytes: jpg.size });
        row.original = jpg;
      }
    }
    const r = await env.processPhoto(row.original);
    if (r.ok) {
      await store().blobs.update(row.photoId, { preview: r.preview, state: 'waiting' });
      await patchPhoto(row.docPath, row.photoId, { sha256: r.sha256, width: r.width, height: r.height });
    } else {
      await store().blobs.update(row.photoId, { state: 'waiting', error: `No preview: ${r.error}` }); // original still uploads
    }
  }
}

async function drainBlobs(kind: 'preview' | 'original') {
  const now = Date.now();
  const rows = (await store().blobs.byState('waiting', 'uploading'))
    .filter((r) => r.nextAt <= now && (kind === 'original' || (r.preview && !r.previewAssetId)));
  for (let row of rows) {
    if (!env.online()) return;
    if (kind === 'preview') {
      try {
        const up = await withTimeout(assets!.upload(row.preview!, { type: 'image/jpeg' }), 60_000);
        await store().blobs.update(row.photoId, { previewAssetId: up.id });
      } catch (e) { await failed(row, e); }
      continue;
    }
    const fresh0 = await store().blobs.get(row.photoId);
    if (fresh0) row = fresh0; // mime may have changed (HEIC → JPEG)
    const type = row.kind === 'doc' ? row.mime : UPLOADABLE[row.mime];
    if (!type) { await failed(row, { code: 'unsupported_type', message: `${row.mime} can't be stored. On iPhone: Settings › Camera › Formats › Most Compatible.` }); continue; }
    if (!row.original) { await failed(row, { code: 'invalid_request', message: 'Original no longer on this device' }); continue; }
    await store().blobs.update(row.photoId, { state: 'uploading' });
    try {
      const up = await withTimeout(assets!.upload(row.original, { type }), 120_000);
      const fresh = await store().blobs.get(row.photoId);
      if (!fresh) continue; // deleted while uploading
      if (row.kind === 'doc') await patchDoc(row.siteId, row.photoId, { assetId: up.id });
      else await patchPhoto(row.docPath, row.photoId, { assetId: up.id, previewAssetId: fresh.previewAssetId ?? null });
      // imported originals still live in the source folder: free the space now
      await store().blobs.update(row.photoId, { state: 'synced', syncedAt: Date.now(), error: null, ...(row.sourcePath ? { original: null } : {}) });
    } catch (e) { await failed(row, e); }
  }
}

async function failed(row: BlobRow, e: unknown) {
  const code = codeOf(e);
  const attempts = row.attempts + 1;
  const dead = PERMANENT.has(code) || attempts >= MAX_ATTEMPTS;
  await store().blobs.update(row.photoId, {
    state: dead ? 'failed' : 'waiting', attempts, error: (e as { message?: string })?.message ?? code,
    nextAt: Date.now() + Math.min(300_000, 1000 * 2 ** (attempts - 1)), // 1 s → 5 min
  });
}

/** Sync sheet "Retry failed". */
export async function retryFailed() {
  for (const r of await store().blobs.byState('failed')) await store().blobs.update(r.photoId, { state: 'waiting', attempts: 0, nextAt: 0 });
  await store().outbox.clearPoison();
  kick(0);
}

// ponytail: on the phone an evicted original's file stays on disk; delete files here if storage fills up.
async function evictOld() {
  const cutoff = Date.now() - EVICT_AFTER;
  for (const r of await store().blobs.byState('synced')) if (r.original && (r.syncedAt ?? 0) < cutoff) await store().blobs.update(r.photoId, { original: null });
}

// ---------- pull ----------
async function applyRemote(table: 'sites' | 'panels', path: string, remote: Record<string, unknown>) {
  await store().tx(async () => {
    const pending = (await store().outbox.byPath(path)).filter((e) => !e.poisoned);
    const doc = rebase(remote, pending);
    if (doc) await (store()[table] as unknown as { put(d: unknown): Promise<void> }).put(doc);
  });
}

const panelSubs = new Map<string, Unsub>();
function subscribe() {
  db!.collection('sites').onSnapshot(
    async (snap) => {
      for (const d of snap.docs) if (d.exists) await applyRemote('sites', `sites/${d.id}`, { ...d.data(), id: d.id });
      if (!snap.metadata.fromCache) set({ lastPullAt: Date.now(), connected: true });
      const wanted = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as { deletedAt?: string; updatedAt?: string }) }))
        .filter((s) => !s.deletedAt)
        .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
        .slice(0, MAX_SITE_SUBS)
        .map((s) => s.id);
      for (const id of wanted) {
        if (panelSubs.has(id)) continue;
        panelSubs.set(id, db!.collection(`sites/${id}/panels`).onSnapshot(
          async (ps) => { for (const p of ps.docs) if (p.exists) await applyRemote('panels', `sites/${id}/panels/${p.id}`, { ...p.data(), id: p.id }); },
          (e) => set({ lastError: `${e.code}: ${e.message}` }),
        ));
      }
    },
    (e) => set({ lastError: `${e.code}: ${e.message}`, connected: false }),
  );
}

// ---------- lifecycle ----------
export async function startSync(e: SyncEnv, caps: () => Promise<{ db: DB | null; assets: Assets | null; actor: string | null }>) {
  if (started) return;
  started = true;
  env = e;
  set({ online: env.online() });
  for (const r of await store().blobs.byState('uploading')) await store().blobs.update(r.photoId, { state: 'waiting' }); // interrupted last time
  env.persist?.();
  hooks.afterWrite = () => kick(300); // short: new photos get previews right away
  env.onOnline((online) => { set({ online }); if (online) kick(0); });
  env.onResume(() => kick(0));
  setInterval(() => { if (env.foreground()) void syncOnce(); }, 30_000);
  void syncOnce(); // process any photos left from last session, even before the platform answers

  const c = await caps();
  db = c.db; assets = c.assets;
  hooks.actor = c.actor ?? 'unknown';
  set({ connected: db ? state.connected : false, canUpload: !!assets });
  if (db) subscribe();
  kick(0);
}

// ---------- status for the UI ----------
export type SyncStatus =
  | { kind: 'synced' } | { kind: 'waiting'; n: number } | { kind: 'saving'; n: number }
  | { kind: 'offline'; n: number } | { kind: 'issue'; n: number } | { kind: 'local' };
export type SyncCounts = { outbox: number; poisoned: number; waiting: number; failed: number; failedRows: BlobRow[] };
export const NO_COUNTS: SyncCounts = { outbox: 0, poisoned: 0, waiting: 0, failed: 0, failedRows: [] };

export function useEngine() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

/** Read inside each app's live query (Dexie useLiveQuery on the web, the SQLite store's change feed on the phone). */
export async function syncCounts(): Promise<SyncCounts> {
  const [o, blobs] = await Promise.all([store().outbox.count(), store().blobs.byState('pending', 'local', 'waiting', 'uploading', 'failed')]);
  const waiting = blobs.filter((b) => b.state !== 'failed');
  return { outbox: o.all, poisoned: o.poisoned, waiting: waiting.length, failed: blobs.length - waiting.length, failedRows: blobs.filter((b) => b.state === 'failed') };
}

export function syncStatus(e: Engine, c: SyncCounts): SyncStatus {
  const n = c.waiting;
  if (c.poisoned || c.failed) return { kind: 'issue', n: c.poisoned + c.failed };
  if (!e.online) return { kind: 'offline', n };
  if (e.connected === false) return { kind: 'local' };
  if (n) return { kind: 'waiting', n };
  if (c.outbox) return { kind: 'saving', n: c.outbox };
  return { kind: 'synced' };
}
