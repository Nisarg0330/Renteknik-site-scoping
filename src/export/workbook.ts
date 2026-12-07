import type { Cell, Row, Worksheet } from 'exceljs';
import { ISSUE_LABEL, type ExportPlan } from '../domain/exportPlan';
import type { Issue } from '../domain/hierarchy';
import { safeCell } from '../domain/naming';
import type { Site } from '../domain/types';

// ExcelJS is lazy-loaded (≈250 KB gz) and runs on the main thread.
// ponytail: no export.worker; move it there if sites past ~5,000 rows freeze the UI.

/** Colours as #RRGGBB, read from the --xl-* tokens by the caller. */
export interface Palette { brand: string; header: string; onHeader: string; zone: string; panel: string; warn: string; danger: string; main: string; submain: string; panelType: string; unset: string }
export const PALETTE_KEYS: Record<keyof Palette, string> = {
  brand: '--xl-brand', header: '--xl-header', onHeader: '--xl-on-header', zone: '--xl-zone', panel: '--xl-panel', warn: '--xl-warn',
  danger: '--xl-danger', main: '--xl-main', submain: '--xl-submain', panelType: '--xl-panel-type', unset: '--xl-unset',
};

export interface MissingPhoto { file: string; reason: string }
export interface WorkbookInput { site: Site; plan: ExportPlan; exportedBy: string; exportedAt: Date; palette: Palette; missing: MissingPhoto[] }

const argb = (hex: string) => 'FF' + hex.trim().replace('#', '').toUpperCase();
const RED: Issue[] = ['orphan', 'exceeds_parent'];
const txt = (s: string | null | undefined) => safeCell(s ?? '');

function header(ws: Worksheet, row: Row, c: Palette) {
  row.eachCell((cell: Cell) => {
    cell.font = { bold: true, color: { argb: argb(c.onHeader) } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(c.header) } };
    cell.alignment = { vertical: 'middle' };
  });
  row.height = 20;
  ws.autoFilter = { from: { row: row.number, column: 1 }, to: { row: row.number, column: row.cellCount } };
  ws.views = [{ state: 'frozen', ySplit: row.number }];
}
const fill = (row: Row, hex: string) => row.eachCell({ includeEmpty: true }, (cell: Cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: argb(hex) } }; });

export async function buildWorkbook({ site, plan, exportedBy, exportedAt, palette: c, missing }: WorkbookInput): Promise<Blob> {
  const { Workbook } = (await import('exceljs')).default;
  const wb = new Workbook();
  wb.creator = 'Renteknik Site Scoping';
  wb.created = exportedAt;

  // ---- Scope: site details rows 1-6, header row 8 ----
  const s = wb.addWorksheet('Scope');
  s.columns = [
    { width: 10 }, { width: 18 }, { width: 18 }, { width: 11 }, { width: 9 }, { width: 9 }, { width: 16 },
    { width: 22 }, { width: 11 }, { width: 36 }, { width: 8 }, { width: 60 },
  ];
  // TODO(design): CONFIRM — official logo image above the details once the SVG/PNG arrives.
  const details: [string, string][] = [
    ['Client', site.clientName], ['Site', site.siteName], ['Address', site.address ?? ''], ['Notes', site.notes],
    ['Exported at', exportedAt.toLocaleString()], ['Exported by', exportedBy],
  ];
  details.forEach(([k, v], i) => {
    const r = s.getRow(i + 1);
    r.getCell(1).value = k;
    r.getCell(1).font = { bold: true, color: { argb: argb(c.brand) } };
    r.getCell(2).value = txt(v);
    s.mergeCells(i + 1, 2, i + 1, 12);
  });
  const h = s.getRow(8);
  h.values = ['Row type', 'Zone', 'Panel', 'Panel type', 'Panel A', 'Panel V', 'Fed from', 'Item / breaker', 'Breaker A', 'Notes', 'Photos', 'Photo files'];
  header(s, h, c);
  for (const r of plan.scope) {
    const row = s.addRow([r.rowType, txt(r.zone), txt(r.panel), r.panelType, r.panelA, r.panelV, txt(r.fedFrom), txt(r.item), r.breakerA, txt(r.notes), r.photoCount, r.photoFiles]);
    if (r.rowType !== 'Item') { row.font = { bold: true }; fill(row, r.rowType === 'Zone' ? c.zone : c.panel); }
    row.getCell(10).alignment = { wrapText: true, vertical: 'top' };
  }

  // ---- Hierarchy: one row per HierRow, same order as the on-screen tree ----
  const t = wb.addWorksheet('Hierarchy');
  t.columns = [{ width: 7 }, { width: 34 }, { width: 10 }, { width: 18 }, { width: 18 }, { width: 9 }, { width: 9 }, { width: 18 }, { width: 22 }, { width: 10 }, { width: 40 }];
  const th = t.getRow(1);
  th.values = ['Level', 'Tree', 'Type', 'Panel', 'Zone', 'Panel A', 'Voltage', 'Fed from', 'Breaker', 'Breaker A', 'Issues'];
  header(t, th, c);
  const dot: Record<string, string> = { Main: c.main, 'Sub-main': c.submain, Panel: c.panelType, 'Not set': c.unset };
  for (const r of plan.hierarchy) {
    const b = r.item ? (r.item.name?.trim() || `Item ${r.item.number}`) : '';
    const row = t.addRow([
      r.depth, '    '.repeat(r.depth) + txt(r.item ? b : r.panel.name), r.level, txt(r.panel.name), txt(r.zoneName),
      r.item ? null : r.panel.ratingA, r.item ? null : r.panel.voltageV, txt(r.item ? '' : r.feederName), txt(b), r.item?.breakerA ?? null,
      r.issues.map((i) => ISSUE_LABEL[i]).join('; '),
    ]);
    if (!r.item) { row.font = { bold: true }; row.getCell(3).font = { bold: true, color: { argb: argb(dot[r.level] ?? c.unset) } }; }
    if (r.issues.length) fill(row, r.issues.some((i) => RED.includes(i)) ? c.danger : c.warn);
  }

  // ---- Missing photos (F5 "export anyway") ----
  if (missing.length) {
    const mws = wb.addWorksheet('Missing photos');
    mws.columns = [{ width: 50 }, { width: 60 }];
    const mh = mws.getRow(1);
    mh.values = ['Photo file', 'Why it is not in this export'];
    header(mws, mh, c);
    for (const m of missing) fill(mws.addRow([m.file, txt(m.reason)]), c.warn);
  }

  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
