// Browser side of the shared sync engine (packages/data/src/sync.ts): connectivity events,
// the photo worker, HEIC conversion, the folder-import feed, and live counts from IndexedDB.
import { useLiveQuery } from 'dexie-react-hooks';
import { NO_COUNTS, startSync as start, syncCounts, syncStatus, useEngine, type PhotoResult, type SyncStatus } from './repo';
import { use } from '../platform';
import { feed } from './importer';
import type { PhotoJob, PhotoResult as WorkerResult } from '../workers/photo.worker';

export { kick, retryFailed, syncOnce, useEngine, type SyncStatus } from './repo';

let worker: Worker | null = null;
/** Never hangs: a blocked or crashed worker yields ok:false and the original still uploads. */
function processPhoto(file: Blob): Promise<PhotoResult> {
  const id = String(Math.random());
  return new Promise((res) => {
    const fail = (error: string) => { clearTimeout(t); worker?.terminate(); worker = null; res({ ok: false, error }); };
    const t = setTimeout(() => fail('timed out'), 30_000);
    try {
      worker ??= new Worker(new URL('../workers/photo.worker.ts', import.meta.url), { type: 'module' });
    } catch (e) { return fail(String(e)); }
    const w = worker;
    const on = (e: MessageEvent<WorkerResult>) => {
      if (e.data.id !== id) return;
      clearTimeout(t); w.removeEventListener('message', on);
      res(e.data.ok ? { ok: true, sha256: e.data.sha256, width: e.data.width, height: e.data.height, preview: e.data.preview } : { ok: false, error: e.data.error });
    };
    w.addEventListener('message', on);
    w.addEventListener('error', (e) => fail(e.message || 'worker failed'), { once: true });
    w.postMessage({ id, file } satisfies PhotoJob);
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

export const startSync = () =>
  start(
    {
      online: () => navigator.onLine,
      onOnline: (cb) => { addEventListener('online', () => cb(true)); addEventListener('offline', () => cb(false)); },
      onResume: (cb) => document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') cb(); }),
      foreground: () => document.visibilityState === 'visible',
      processPhoto: (b) => processPhoto(b as Blob),
      toJpeg: (b) => toJpeg(b as Blob),
      feed,
      persist: () => void navigator.storage?.persist?.(),
    },
    async () => {
      const [db, assets, u] = await Promise.all([use('db'), use('assets'), use('user')]);
      return { db, assets, actor: (await u?.id()) ?? null };
    },
  );

export const useSyncCounts = () => useLiveQuery(syncCounts, [], NO_COUNTS);
export const useSyncStatus = (): SyncStatus => syncStatus(useEngine(), useSyncCounts());
