// Supabase backend (supabase/schema.sql), shared by the web build and the phone app:
// Postgres documents with deep-merge updates, Realtime live updates, Storage for files, team roles.
import { newId } from '@renteknik/domain';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Assets, Bytes, CollRef, DB, DocRef, DocSnap, PlatformError, Query, QuerySnap, Unsub } from './platform';

const BUCKET = 'assets';
const URL_TTL = 24 * 3600; // ponytail: signed URLs cached per session; reopen the app after a day if images 403

type Row = { path: string; data: Record<string, unknown> };
const meta = { fromCache: false, hasPendingWrites: false };
const idOf = (path: string) => path.split('/').pop()!;
const snapOf = (path: string, data?: Record<string, unknown>): DocSnap => ({ id: idOf(path), exists: !!data, data: () => data, metadata: meta });

/** Postgres/PostgREST errors → the codes the sync engine understands. */
export function sbErr(e: { code?: string; message?: string; statusCode?: string } | null | undefined): PlatformError {
  const c = e?.code ?? e?.statusCode ?? '';
  const code = c === '42501' || c === '403' ? 'permission_denied' : /^(22|23)/.test(c) || c === '400' ? 'invalid_argument' : c === '413' ? 'too_large' : 'unavailable';
  return { code, message: e?.message ?? 'Request failed' };
}
async function run<T>(p: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
  const { data, error } = await p;
  if (error) throw sbErr(error as never);
  return data;
}

export type Role = 'owner' | 'editor' | 'contributor';

/**
 * readBytes: how to turn stored bytes into something Storage accepts. The web passes Blobs straight
 * through; the phone reads the file at { uri } into an ArrayBuffer.
 */
export function supabaseBackend(sb: SupabaseClient, readBytes: (b: Bytes) => Promise<Blob | ArrayBuffer> = async (b) => b as Blob) {
  /** One Realtime channel per subscription; refetches on (re)connect so nothing is missed while offline. */
  function live(filter: string, fetchAll: () => Promise<Row[]>, emit: (rows: Map<string, Record<string, unknown>>) => void, onErr?: (e: PlatformError) => void): Unsub {
    const rows = new Map<string, Record<string, unknown>>();
    const load = () => fetchAll().then((rs) => { rs.forEach((r) => rows.set(r.path, r.data)); emit(rows); }, (e) => onErr?.(e));
    const ch = sb.channel(`docs:${filter}:${newId()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs', filter }, (p) => {
        const r = p.new as Row | undefined;
        if (r?.path) { rows.set(r.path, r.data); emit(rows); }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') void load();
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') onErr?.({ code: 'unavailable', message: `Live updates ${status.toLowerCase()}` });
      });
    return () => { void sb.removeChannel(ch); };
  }

  function docRef(path: string): DocRef {
    const get = async () => {
      const r = await run(sb.from('docs').select('path,data').eq('path', path).maybeSingle());
      return snapOf(path, (r as Row | null)?.data);
    };
    return {
      id: idOf(path), path, get,
      set: (d) => run(sb.rpc('doc_set', { p_path: path, p_data: d })).then(() => {}),
      update: (d) => run(sb.rpc('doc_update', { p_path: path, p_data: d })).then(() => {}),
      delete: async () => { throw sbErr({ code: '42501', message: 'Documents are never hard-deleted' }); },
      onSnapshot: (next, e) => live(`path=eq.${path}`, async () => { const s = await get(); return s.exists ? [{ path, data: s.data()! }] : []; },
        (rows) => next(snapOf(path, rows.get(path))), e),
      collection: (p) => coll(`${path}/${p}`),
    };
  }

  function query(path: string, mods: ((q: any) => any)[] = []): Query { // eslint-disable-line @typescript-eslint/no-explicit-any
    const fetchAll = async () => {
      let q = sb.from('docs').select('path,data').eq('collection', path);
      for (const m of mods) q = m(q);
      return (await run(q)) as Row[];
    };
    const qs = (rows: Row[]): QuerySnap => ({ docs: rows.map((r) => snapOf(r.path, r.data)), size: rows.length, metadata: meta });
    return {
      where: (f, op, v) => {
        if (op !== '==') throw sbErr({ code: '400', message: `where(${op}) not supported` });
        return query(path, [...mods, (q) => q.eq(`data->>${f}`, String(v))]);
      },
      orderBy: (f, dir) => query(path, [...mods, (q) => q.order(`data->>${f}`, { ascending: dir !== 'desc' })]),
      limit: (n) => query(path, [...mods, (q) => q.limit(n)]),
      get: () => fetchAll().then(qs),
      onSnapshot: (next, e) => live(`collection=eq.${path}`, fetchAll, (rows) => next(qs([...rows].map(([p, data]) => ({ path: p, data })))), e),
    };
  }
  const coll = (path: string): CollRef => ({ ...query(path), path, doc: (id) => docRef(`${path}/${id ?? newId()}`) });
  const db: DB = { doc: docRef, collection: coll };

  const uid = async () => (await sb.auth.getSession()).data.session?.user.id ?? null;

  const assets: Assets = {
    async upload(b, o) {
      const contentType = o?.type ?? b.type ?? 'application/octet-stream';
      const name = `${await uid()}/${newId()}`;
      await run(sb.storage.from(BUCKET).upload(name, await readBytes(b), { contentType, upsert: false }));
      return { id: name, url: '', sizeBytes: b.size, contentType };
    },
    // ponytail: no per-project usage API on the client; the claude.ai platform check's quota row reads 0 here.
    list: async () => ({ assets: [], usage: { files: 0, bytes: 0, maxFiles: 0, maxBytes: 0 } }),
    delete: async (id) => { await run(sb.storage.from(BUCKET).remove([id])); return { deleted: true }; },
  };

  let roleP: Promise<{ role: Role; name: string } | null> | null = null;
  const role = () => (roleP ??= uid().then(async (id) => (id ? ((await run(sb.from('roles').select('role,name').eq('uid', id).maybeSingle())) as { role: Role; name: string } | null) : null)).catch(() => null));

  return {
    db, assets, uid, role,
    assetUrl: async (id: string) => {
      const r = await run(sb.storage.from(BUCKET).createSignedUrl(id, URL_TTL));
      if (!r?.signedUrl) throw sbErr({ code: '404', message: 'File not found' });
      return r.signedUrl;
    },
    assetBlob: async (id: string) => {
      const b = await run(sb.storage.from(BUCKET).download(id));
      if (!b) throw sbErr({ code: '404', message: 'File not found' });
      return b;
    },
  };
}
