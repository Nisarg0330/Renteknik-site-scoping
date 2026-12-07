import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildWorkbook, type Palette } from './workbook';
import { planExport } from '../domain/exportPlan';
import type { Meta, Panel, Site } from '../domain/types';

const m = (id: string): Meta => ({ id, createdAt: '', updatedAt: '', createdBy: '', updatedBy: '', deletedAt: null });
const site: Site = {
  ...m('s'), clientName: '=HYPERLINK("x")', siteName: 'HQ', address: null, notes: '', source: 'app', importedFrom: null, status: 'scoping',
  lastExportedAt: null, docs: {}, photos: {}, zones: { z: { ...m('z'), name: 'Basement', order: 0, notes: '' } },
};
const panel: Panel = {
  ...m('p'), siteId: 's', zoneId: 'z', name: 'MDP', order: 0, panelType: 'unset', ratingA: 400, voltageV: 600, fedFrom: null, notes: '',
  photos: {}, items: { i: { ...m('i'), number: 1, name: null, order: 1, breakerA: 20, notes: '' } },
};
const pal = Object.fromEntries(['brand', 'header', 'onHeader', 'zone', 'panel', 'warn', 'danger', 'main', 'submain', 'panelType', 'unset'].map((k) => [k, '#112233'])) as unknown as Palette;

describe('workbook (golden)', () => {
  it('writes Scope, Hierarchy and Missing photos sheets that Excel can read', async () => {
    const blob = await buildWorkbook({ site, plan: planExport(site, [panel]), exportedBy: 'Tester', exportedAt: new Date(0), palette: pal, missing: [{ file: 'a.jpg', reason: 'waiting' }] });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Scope', 'Hierarchy', 'Missing photos']);
    const s = wb.getWorksheet('Scope')!;
    expect(s.getCell('B1').value).toBe(`'=HYPERLINK("x")`); // formula injection neutralised
    expect(s.getRow(8).getCell(1).value).toBe('Row type');
    expect(s.views[0]).toMatchObject({ state: 'frozen', ySplit: 8 });
    expect([2, 3, 4].map((n) => s.getRow(8 + n - 1).getCell(1).value)).toEqual(['Zone', 'Panel', 'Item']);
    expect(s.getRow(11).getCell(9).value).toBe(20); // numeric, not text
    const h = wb.getWorksheet('Hierarchy')!;
    expect(h.getRow(2).values).toEqual([, 0, 'MDP', 'Not set', 'MDP', 'Basement', 400, 600, '', '', null, 'Type not set'].map((v) => v ?? undefined));
  });
});
