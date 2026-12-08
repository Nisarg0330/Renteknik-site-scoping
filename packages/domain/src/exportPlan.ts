import { buildHierarchy, type HierRow, type Issue } from './hierarchy';
import { extFor, photoBase, segment, uniquifier } from './naming';
import { itemLabel, live, type Panel, type Photo, type Site } from './types';

// Pure: everything the export writes, computed once so the workbook's file
// names and the zip's entries can never disagree. Golden-tested.

export interface ExportPhoto { photo: Photo; docPath: string; path: string; name: string }
export type RowType = 'Zone' | 'Panel' | 'Item';
export interface ScopeRow {
  rowType: RowType; zone: string; panel: string; panelType: string; panelA: number | null; panelV: number | null;
  fedFrom: string; item: string; breakerA: number | null; notes: string; photoCount: number; photoFiles: string;
}
export interface ExportPlan { root: string; workbookName: string; scope: ScopeRow[]; hierarchy: HierRow[]; photos: ExportPhoto[] }

export const TYPE_LABEL = { main: 'Main', submain: 'Sub-main', panel: 'Panel', unset: 'Not set' } as const;
export const ISSUE_LABEL: Record<Issue, string> = {
  not_set: 'Type not set', missing_rating: 'No rating', missing_voltage: 'No voltage',
  exceeds_parent: 'Rating above feeder', missing_breaker: 'No breaker size', orphan: 'Feeder missing or loop',
};

const byOrder = <T extends { order: number; id: string }>(a: T, b: T) => a.order - b.order || (a.id < b.id ? -1 : 1);

export function planExport(site: Site, allPanels: Panel[]): ExportPlan {
  const root = segment(site.siteName);
  const unique = uniquifier();
  const zones = live(site.zones).sort(byOrder);
  const zoneIds = new Set(zones.map((z) => z.id));
  const panels = allPanels.filter((p) => !p.deletedAt && p.siteId === site.id && zoneIds.has(p.zoneId));
  const byId = new Map(panels.map((p) => [p.id, p]));
  const feeder = (p: Panel) => (p.fedFrom === 'utility' ? 'Utility' : p.fedFrom ? byId.get(p.fedFrom)?.name ?? '' : '');

  const scope: ScopeRow[] = [];
  const photos: ExportPhoto[] = [];
  const name = (list: Photo[], docPath: string, zone: string, base: (k: number) => string) => {
    const names = list.sort(byOrder).map((ph, i) => {
      const n = unique(base(i + 1), extFor(ph.mime, ph.originalFilename));
      photos.push({ photo: ph, docPath, name: n, path: `${root}/Photos/${segment(zone)}/${n}` });
      return n;
    });
    return { photoCount: names.length, photoFiles: names.join('; ') };
  };
  const blank = { panel: '', panelType: '', panelA: null, panelV: null, fedFrom: '', item: '', breakerA: null };

  for (const z of zones) {
    const zp = live(site.photos).filter((p) => p.ownerId === z.id);
    scope.push({ rowType: 'Zone', zone: z.name, ...blank, notes: z.notes, ...name(zp, `sites/${site.id}`, z.name, (k) => photoBase(z.name, null, null, k)) });
    for (const p of panels.filter((x) => x.zoneId === z.id).sort(byOrder)) {
      const docPath = `sites/${site.id}/panels/${p.id}`;
      const own = live(p.photos);
      scope.push({
        rowType: 'Panel', zone: z.name, ...blank, panel: p.name, panelType: TYPE_LABEL[p.panelType], panelA: p.ratingA, panelV: p.voltageV, fedFrom: feeder(p),
        notes: p.notes, ...name(own.filter((ph) => ph.ownerId === p.id), docPath, z.name, (k) => photoBase(z.name, p.name, null, k)),
      });
      for (const i of live(p.items).sort((a, b) => a.number - b.number)) {
        scope.push({
          rowType: 'Item', zone: z.name, ...blank, panel: p.name, item: itemLabel(i), breakerA: i.breakerA, notes: i.notes,
          ...name(own.filter((ph) => ph.ownerId === i.id), docPath, z.name, (k) => photoBase(z.name, p.name, i.number, k)),
        });
      }
    }
  }
  return { root, workbookName: `${root}-Scope.xlsx`, scope, hierarchy: buildHierarchy(panels, site.zones), photos };
}

/** Splits photos into zip parts of at most `max` bytes (the first part also holds the workbook). */
export function splitParts<T extends { photo: { bytes: number } }>(photos: T[], max: number): T[][] {
  const parts: T[][] = [[]];
  let size = 0;
  for (const p of photos) {
    if (size + p.photo.bytes > max && parts[parts.length - 1]!.length) { parts.push([]); size = 0; }
    parts[parts.length - 1]!.push(p);
    size += p.photo.bytes;
  }
  return parts;
}
