import { live, type Item, type Panel, type PanelType, type Zone } from './types';

export type Issue = 'not_set' | 'missing_rating' | 'missing_voltage' | 'exceeds_parent' | 'missing_breaker' | 'orphan';
export type Level = 'Main' | 'Sub-main' | 'Panel' | 'Not set' | 'Breaker';

export interface HierRow {
  depth: number;
  level: Level;
  panel: Panel;
  zoneName: string;
  feederName: string; // 'Utility', parent panel name, or ''
  item?: Item; // Breaker rows only
  issues: Issue[];
}

const LEVEL: Record<PanelType, Level> = { main: 'Main', submain: 'Sub-main', panel: 'Panel', unset: 'Not set' };
const RANK: Record<PanelType, number> = { main: 0, submain: 1, panel: 2, unset: 3 };
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byPanel = (a: Panel, b: Panel) => RANK[a.panelType] - RANK[b.panelType] || collator.compare(a.name, b.name) || (a.id < b.id ? -1 : 1);
const byNumber = (a: Item, b: Item) => a.number - b.number || (a.id < b.id ? -1 : 1);

/**
 * One flattened walk feeds both the on-screen tree and the Hierarchy sheet.
 * Unlike the TRD sketch, panels never reachable from a root (fed from a deleted
 * panel, or caught in a loop after a merge) are appended at root with 'orphan'
 * so nothing silently disappears.
 */
export function buildHierarchy(allPanels: Panel[], zones: Record<string, Zone>): HierRow[] {
  const panels = allPanels.filter((p) => !p.deletedAt);
  const ids = new Set(panels.map((p) => p.id));
  const children = new Map<string, Panel[]>();
  const roots: Panel[] = [];
  for (const p of panels) {
    if (!p.fedFrom || p.fedFrom === 'utility') roots.push(p);
    else if (ids.has(p.fedFrom)) (children.get(p.fedFrom) ?? children.set(p.fedFrom, []).get(p.fedFrom)!).push(p);
  }

  const out: HierRow[] = [];
  const seen = new Set<string>();
  const zoneName = (p: Panel) => zones[p.zoneId]?.name ?? '';

  const visit = (p: Panel, depth: number, parent: Panel | null, orphan = false) => {
    if (seen.has(p.id)) return;
    seen.add(p.id);
    const issues: Issue[] = [];
    if (orphan) issues.push('orphan');
    if (p.panelType === 'unset') issues.push('not_set');
    if (p.ratingA === null) issues.push('missing_rating');
    if (p.voltageV === null) issues.push('missing_voltage');
    if (parent?.ratingA != null && p.ratingA != null && p.ratingA > parent.ratingA) issues.push('exceeds_parent');
    const feederName = p.fedFrom === 'utility' ? 'Utility' : parent?.name ?? '';
    out.push({ depth, level: LEVEL[p.panelType], panel: p, zoneName: zoneName(p), feederName, issues });
    for (const i of live(p.items).sort(byNumber)) {
      out.push({
        depth: depth + 1, level: 'Breaker', panel: p, zoneName: zoneName(p), feederName: p.name, item: i,
        issues: i.breakerA === null ? ['missing_breaker'] : [],
      });
    }
    for (const c of (children.get(p.id) ?? []).sort(byPanel)) visit(c, depth + 1, p);
  };

  roots.sort(byPanel).forEach((r) => visit(r, 0, null));
  panels.filter((p) => !seen.has(p.id)).sort(byPanel).forEach((p) => visit(p, 0, null, true));
  return out;
}
