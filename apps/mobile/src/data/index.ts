// The phone's data layer: the shared repo + sync engine (packages/data) on SQLite, Supabase and phone events.
import { configure, NO_COUNTS, startSync, syncCounts, syncStatus, useEngine, type SyncStatus } from '@renteknik/data';
import { supabaseBackend } from '@renteknik/data/supabase';
import { addNetworkStateListener, getNetworkStateAsync } from 'expo-network';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { processPhoto, readBytes } from './files';
import { onChange, store } from './store';
import { sb } from './supabase';

export const backend = supabaseBackend(sb, readBytes);
configure({ store, assets: async () => backend.assets });

export * from '@renteknik/data';
export { q, onChange, wipe } from './store';
export { keep, uriOf } from './files';
export { sb } from './supabase';

let online = true;
let syncing = false;
/** Call once signed in as a team member. */
export function startPhoneSync() {
  if (syncing) return;
  syncing = true;
  void getNetworkStateAsync().then((n) => { online = n.isConnected !== false; });
  void startSync(
    {
      online: () => online,
      onOnline: (cb) => addNetworkStateListener((n) => { const next = n.isConnected !== false && n.isInternetReachable !== false; if (next !== online) { online = next; cb(next); } }),
      onResume: (cb) => AppState.addEventListener('change', (s) => { if (s === 'active') cb(); }),
      foreground: () => AppState.currentState === 'active',
      processPhoto,
    },
    async () => ({ db: backend.db, assets: backend.assets, actor: await backend.uid() }),
  );
}

/** Re-runs `fn` whenever the device store changes. undefined = still loading. */
export function useQuery<T>(fn: () => Promise<T>, deps: unknown[] = []): T | undefined {
  const [v, setV] = useState<T | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    const load = () => void fn().then((x) => { if (alive) setV(x); });
    load();
    const off = onChange(load);
    return () => { alive = false; off(); };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

export const useSyncCounts = () => useQuery(syncCounts) ?? NO_COUNTS;
export const useSyncStatus = (): SyncStatus => syncStatus(useEngine(), useSyncCounts());

/** PRD: only Owners and Editors delete a site. */
export function useCanEdit() {
  const [ok, setOk] = useState(false);
  useEffect(() => { void backend.role().then((r) => setOk(r?.role === 'owner' || r?.role === 'editor')); }, []);
  return ok;
}
