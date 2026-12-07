import { useLiveQuery } from 'dexie-react-hooks';
import { live, type Panel, type Site } from '../domain/types';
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

export interface Counts { zones: number; panels: number; items: number; photos: number; notSet: number }
export function counts(site: Site, panels: Panel[]): Counts {
  const zones = live(site.zones);
  const zoneIds = new Set(zones.map((z) => z.id));
  const ps = panels.filter((p) => p.siteId === site.id && zoneIds.has(p.zoneId));
  return {
    zones: zones.length,
    panels: ps.length,
    items: ps.reduce((n, p) => n + live(p.items).length, 0),
    photos: live(site.photos).length + ps.reduce((n, p) => n + live(p.photos).length, 0),
    notSet: ps.filter((p) => p.panelType === 'unset').length,
  };
}

/** Latest change anywhere in the site, for "sorted by last updated". */
export const lastUpdated = (site: Site, panels: Panel[]) =>
  panels.filter((p) => p.siteId === site.id).reduce((m, p) => (p.updatedAt > m ? p.updatedAt : m), site.updatedAt);
