import { useLiveQuery } from 'dexie-react-hooks';
import { local } from './local';

// Screens re-render straight from IndexedDB (TRD "State"); undefined = still loading.

export const useSites = () => useLiveQuery(async () => (await local.sites.toArray()).filter((s) => !s.deletedAt));
export const useSite = (id: string) => useLiveQuery(() => local.sites.get(id), [id]);
export const usePanels = (siteId: string) =>
  useLiveQuery(async () => (await local.panels.where('siteId').equals(siteId).toArray()).filter((p) => !p.deletedAt), [siteId]);
export const useAllPanels = () => useLiveQuery(async () => (await local.panels.toArray()).filter((p) => !p.deletedAt));
export const useBlob = (photoId: string) => useLiveQuery(() => local.blobs.get(photoId), [photoId]);
/** photoId → upload state for every photo still on this device for a site. */
export const useWaitingCount = (siteId?: string) =>
  useLiveQuery(() => (siteId ? local.blobs.where('siteId').equals(siteId) : local.blobs.toCollection()).filter((b) => b.state !== 'synced').count(), [siteId], 0);

export { counts, lastUpdated, type Counts } from '@renteknik/domain';
