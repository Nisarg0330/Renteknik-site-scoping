import { planExport, type Panel, type Site } from '@renteknik/domain';
import { cfg, updateSite } from './repo';

export const PART_BYTES = 1024 ** 3; // F6: 1 GB parts

/** Export preflight. `waiting`: photos neither uploaded nor on this device (another phone still holds them). */
export async function preflight(site: Site, panels: Panel[]) {
  const plan = planExport(site, panels);
  const rows = await Promise.all(plan.photos.map((p) => cfg.store.blobs.get(p.photo.id)));
  const waiting = plan.photos.filter((p, i) => !p.photo.assetId && !rows[i]?.original);
  const hier = plan.hierarchy;
  return {
    plan, waiting,
    localOnly: plan.photos.filter((p, i) => !p.photo.assetId && rows[i]?.original).length,
    bytes: plan.photos.reduce((n, p) => n + p.photo.bytes, 0),
    notSet: hier.filter((r) => !r.item && r.issues.includes('not_set')).length,
    noBreaker: hier.filter((r) => r.item && r.issues.includes('missing_breaker')).length,
  };
}

export const markExported = (site: Site) => updateSite(site.id, { status: 'exported', lastExportedAt: new Date().toISOString() });

export const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.max(0.1, b / 1024 ** 2).toFixed(1)} MB`);
