import type { Item } from './types';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Blob);

/** Same semantics as the platform's db.update(): nested objects merge, everything else replaces. */
export function deepMerge<T extends Obj>(base: T, patch: Obj): T {
  const out: Obj = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = isObj(v) && isObj(out[k]) ? deepMerge(out[k] as Obj, v) : v;
  return out as T;
}

export interface Pending { op: 'set' | 'update'; data: Obj }

/**
 * Local view of a document = the remote copy with this device's unsent writes
 * replayed on top, so a live update never hides an edit still in the outbox.
 */
export function rebase<T extends Obj>(remote: T | undefined, pending: Pending[]): T | undefined {
  return pending.reduce<T | undefined>((acc, e) => (e.op === 'set' ? (e.data as T) : deepMerge((acc ?? {}) as T, e.data)), remote);
}

/** Folds consecutive writes to one document into one platform call. */
export function coalesce<E extends Pending & { path: string }>(entries: E[]): { path: string; op: 'set' | 'update'; data: Obj; ids: E[] }[] {
  const out: { path: string; op: 'set' | 'update'; data: Obj; ids: E[] }[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.path === e.path) {
      last.data = e.op === 'set' ? e.data : deepMerge(last.data, e.data);
      if (e.op === 'set') last.op = 'set';
      last.ids.push(e);
    } else out.push({ path: e.path, op: e.op, data: e.data, ids: [e] });
  }
  return out;
}

/** Item numbers never reuse a deleted item's number, so photo file names stay stable. */
export const nextItemNumber = (items: Record<string, Pick<Item, 'number'>>) =>
  Object.values(items).reduce((m, i) => Math.max(m, i.number), 0) + 1;
