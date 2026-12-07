import { useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { coalesce, rebase } from '../domain/merge';
import { use, type Assets, type DB, type Unsub } from '../platform';
import { local, type BlobRow } from './local';
import { hooks, patchDoc, patchPhoto } from './repo';
import { feed } from './importer';
import type { PhotoJob, PhotoResult } from '../workers/photo.worker';

// Sync engine (TRD "Sync protocol", reshaped by docs/spike-results.md):
// push outbox → process photos → upload previews → upload originals; remote
// changes arrive through live subscriptions and are rebased over unsent writes.

const UPLOADABLE: Record<string, string> = { 'image/jpeg': 'image/jpeg', 'image/jpg': 'image/jpeg', 'image/png': 'image/png', 'image/webp': 'image/webp', 'image/gif': 'image/gif' };
const MAX_ATTEMPTS = 8;
const EVICT_AFTER = 7 * 86400_000;
const MAX_SITE_SUBS = 60; // ponytail: platform caps 64 live subscriptions per view; page panels per site past 60 sites
const PERMANENT = new Set(['too_large', 'unsupported_type', 'invalid_request', 'not_granted']);

type Engine = { online: boolean; connected: boolean | null; canUpload: boolean; lastPullAt: number | null; lastError: string | null };
let state: Engine = { online: navigator.onLine, connected: null, canUpload: false, lastPullAt: null, lastError: null };
const listeners = new Set<() => void>();
const set = (p: Partial<Engine>) => { state = { ...state, ...p }; listeners.forEach((l) => l()); };

let db: DB | null = null;
let assets: Assets | null = null;
let running = false, again = false, started = false, fed = 0;
let debounce: ReturnType<typeof setTimeout> | undefined;

const withTimeout = <T,>(p: Promise<T>, ms: number) =>
  Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej({ code: 'timeout', message: `No answer in ${ms / 1000} s` }), ms))]);
const codeOf = (e: unknown) => (e as { code?: string })?.code ?? 'unavailable';

export function kick(delay = 1000) {
  clearTimeout(debounce);
  debounce = setTimeout(() => void syncOnce(), delay);
}

export async function syncOnce() {
  if (running) { again = true; return; }
  running = true;
  try {
    fed = await feed();
    await processPhotos(); // works offline: previews are local
    if (!navigator.onLine || !db) return;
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
    const entries = (await local.outbox.orderBy('seq').limit(50).toArray()).filter((e) => !e.poisoned);
    if (!entries.length) return;
    for (const g of coalesce(entries)) {
      const ref = db!.doc(g.path);
      try {
        await withTimeout(g.op === 'set' ? ref.set(g.data) : ref.update(g.data), 20_000);
        await local.outbox.bulkDelete(g.ids.map((e) => e.seq!));
      } catch (e) {
        if (!['invalid_argument', 'permission_denied'].includes(codeOf(e))) throw e; // network / platform: retry next round
        for (const x of g.ids) await local.outbox.update(x.seq!, { poisoned: (e as { message?: string }).message ?? 'Rejected by server' });
      }
    }
  }
}

// ---------- photos ----------
let worker: Worker | null = null;
/** Never hangs: a blocked or crashed worker yields ok:false and the original still uploads. */
function process(job: PhotoJob): Promise<PhotoResult> {
  return new Promise((res) => {
    const fail = (error: string) => { clearTimeout(t); worker?.terminate(); worker = null; res({ id: job.id, ok: false, error }); };
    const t = setTimeout(() => fail('timed out'), 30_000);
    try {
      worker ??= new Worker(new URL('../workers/photo.worker.ts', import.meta.url), { type: 'module' });
    } catch (e) { return fail(String(e)); }
    const w = worker;
    const on = (e: MessageEvent<PhotoResult>) => { if (e.data.id === job.id) { clearTimeout(t); w.removeEventListener('message', on); res(e.data); } };
    w.addEventListener('message', on);
    w.addEventListener('error', (e) => fail(e.message || 'worker failed'), { once: true });
    w.postMessage(job);
  });
}

/** iPhone HEIC → JPEG (the platform refuses HEIC). Lazy: the converter is ~1 MB. */
async function toJpeg(b: Blob): Promise<Blob | null> {
  try {
    const { default: heic2any } = await import('heic2any');
    const out = await heic2any({ blob: b, toType: 'image/jpeg', quality: 0.92 });
    return Array.isArray(out) ? out[0] ?? null : out;
  } catch { return null; } // upload then fails with the "Most Compatible" hint
}

/** One photo at a time (memory); each moves local → waiting. */
async function processPhotos() {
  for (;;) {
    const row = await local.blobs.where('state').equals('local').first();
    if (!row) return;
    if (!row.original || row.kind === 'doc') { await local.blobs.update(row.photoId, { state: 'waiting' }); continue; }
    if (/hei[cf]/i.test(row.mime)) {
      const jpg = await toJpeg(row.original);
      if (jpg) {
        await local.blobs.update(row.photoId, { original: jpg, mime: 'image/jpeg' });
        await patchPhoto(row.docPath, row.photoId, { mime: 'image/jpeg', bytes: jpg.size });
        row.original = jpg;
      }
    }
    const r = await process({ id: row.photoId, file: row.original });
    if (r.ok) {
      await local.blobs.update(row.photoId, { preview: r.preview, state: 'waiting' });
      await patchPhoto(row.docPath, row.photoId, { sha256: r.sha256, width: r.width, height: r.height });
    } else {
      await local.blobs.update(row.photoId, { state: 'waiting', error: `No preview: ${r.error}` }); // original still uploads
    }
  }
}

async function drainBlobs(kind: 'preview' | 'original') {
  const now = Date.now();
  const rows = (await local.blobs.where('state').anyOf('waiting', 'uploading').toArray())
    .filter((r) => r.nextAt <= now && (kind === 'original' || (r.preview && !r.previewAssetId)))
    .sort((a, b) => a.createdAt - b.createdAt);
  for (let row of rows) {
    if (!navigator.onLine) return;
    if (kind === 'preview') {
      try {
        const up = await withTimeout(assets!.upload(row.preview!, { type: 'image/jpeg' }), 60_000);
        await local.blobs.update(row.photoId, { previewAssetId: up.id });
      } catch (e) { await failed(row, e); }
      continue;
    }
    const fresh0 = await local.blobs.get(row.photoId);
    if (fresh0) row = fresh0; // mime may have changed (HEIC → JPEG)
    const type = row.kind === 'doc' ? row.mime : UPLOADABLE[row.mime];
    if (!type) { await failed(row, { code: 'unsupported_type', message: `${row.mime} can't be stored. On iPhone: Settings › Camera › Formats › Most Compatible.` }); continue; }
    if (!row.original) { await failed(row, { code: 'invalid_request', message: 'Original no longer on this device' }); continue; }
    await local.blobs.update(row.photoId, { state: 'uploading' });
    try {
      const up = await withTimeout(assets!.upload(row.original, { type }), 120_000);
      const fresh = await local.blobs.get(row.photoId);
      if (!fresh) continue; // deleted while uploading
      if (row.kind === 'doc') await patchDoc(row.siteId, row.photoId, { assetId: up.id });
      else await patchPhoto(row.docPath, row.photoId, { assetId: up.id, previewAssetId: fresh.previewAssetId ?? null });
      // imported originals still live in the source folder: free the space now
      await local.blobs.update(row.photoId, { state: 'synced', syncedAt: Date.now(), error: null, ...(row.sourcePath ? { original: null } : {}) });
    } catch (e) { await failed(row, e); }
  }
}

async function failed(row: BlobRow, e: unknown) {
  const code = codeOf(e);
  const attempts = row.attempts + 1;
  const dead = PERMANENT.has(code) || attempts >= MAX_ATTEMPTS;
  await local.blobs.update(row.photoId, {
    state: dead ? 'failed' : 'waiting', attempts, error: (e as { message?: string })?.message ?? code,
    nextAt: Date.now() + Math.min(300_000, 1000 * 2 ** (attempts - 1)), // 1 s → 5 min
  });
}

/** Sync sheet "Retry failed". */
export async function retryFailed() {
  const rows = await local.blobs.where('state').equals('failed').toArray();
  await local.blobs.bulkUpdate(rows.map((r) => ({ key: r.photoId, changes: { state: 'waiting' as const, attempts: 0, nextAt: 0 } })));
  await local.outbox.toCollection().modify((e) => { delete e.poisoned; });
  kick(0);
}

async function evictOld() {
  const cutoff = Date.now() - EVICT_AFTER;
  const rows = await local.blobs.where('state').equals('synced').toArray();
  const old = rows.filter((r) => r.original && (r.syncedAt ?? 0) < cutoff);
  if (old.length) await local.blobs.bulkUpdate(old.map((r) => ({ key: r.photoId, changes: { original: null } })));
}

// ---------- pull ----------
async function applyRemote(table: 'sites' | 'panels', path: string, remote: Record<string, unknown>) {
  await local.transaction('rw', [local.sites, local.panels, local.outbox], async () => {
    const pending = (await local.outbox.where('path').equals(path).sortBy('seq')).filter((e) => !e.poisoned);
    const doc = rebase(remote, pending);
    if (doc) await (local[table] as unknown as { put(d: unknown): Promise<unknown> }).put(doc);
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
export async function startSync() {
  if (started) return;
  started = true;
  await local.blobs.where('state').equals('uploading').modify({ state: 'waiting' }); // interrupted last time
  void navigator.storage?.persist?.();
  hooks.afterWrite = () => kick(300); // short: new photos get previews right away
  addEventListener('online', () => { set({ online: true }); kick(0); });
  addEventListener('offline', () => set({ online: false }));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(0); });
  setInterval(() => { if (document.visibilityState === 'visible') void syncOnce(); }, 30_000);
  void syncOnce(); // process any photos left from last session, even before the platform answers

  const [d, a, u] = await Promise.all([use('db'), use('assets'), use('user')]);
  db = d; assets = a;
  hooks.actor = (await u?.id()) ?? 'unknown';
  set({ connected: d ? state.connected : false, canUpload: !!a });
  if (db) subscribe();
  kick(0);
}

// ---------- status for the UI ----------
export type SyncStatus =
  | { kind: 'synced' } | { kind: 'waiting'; n: number } | { kind: 'saving'; n: number }
  | { kind: 'offline'; n: number } | { kind: 'issue'; n: number } | { kind: 'local' };

export function useEngine() {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}

export function useSyncCounts() {
  return useLiveQuery(async () => {
    const [outbox, poisoned, blobs] = await Promise.all([
      local.outbox.count(), local.outbox.filter((e) => !!e.poisoned).count(), local.blobs.where('state').anyOf('pending', 'local', 'waiting', 'uploading', 'failed').toArray(),
    ]);
    const waiting = blobs.filter((b) => b.state !== 'failed');
    return { outbox, poisoned, waiting: waiting.length, failed: blobs.length - waiting.length, failedRows: blobs.filter((b) => b.state === 'failed') };
  }, [], { outbox: 0, poisoned: 0, waiting: 0, failed: 0, failedRows: [] as BlobRow[] });
}

export function useSyncStatus(): SyncStatus {
  const e = useEngine();
  const c = useSyncCounts();
  const n = c.waiting;
  if (c.poisoned || c.failed) return { kind: 'issue', n: c.poisoned + c.failed };
  if (!e.online) return { kind: 'offline', n };
  if (e.connected === false) return { kind: 'local' };
  if (n) return { kind: 'waiting', n };
  if (c.outbox) return { kind: 'saving', n: c.outbox };
  return { kind: 'synced' };
}
