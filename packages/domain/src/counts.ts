import { live, type Panel, type Site } from './types';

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
