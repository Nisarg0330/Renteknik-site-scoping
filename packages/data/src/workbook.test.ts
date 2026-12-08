// The phone builds workbooks with ExcelJS's prebuilt 'bare' bundle; make sure that path writes a real xlsx
// and that loading it leaves globals alone (the full bundle's core-js replaced Hermes's Promise).
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { planExport, type Meta, type Panel, type Site } from '@renteknik/domain';
import { workbookBytes, type Palette } from './workbook';

const m = (id: string): Meta => ({ id, createdAt: '', updatedAt: '', createdBy: '', updatedBy: '', deletedAt: null });
const site: Site = {
  ...m('s'), clientName: 'Acme', siteName: 'HQ', address: null, notes: '', source: 'app', importedFrom: null, status: 'scoping',
  lastExportedAt: null, docs: {}, photos: {}, zones: { z: { ...m('z'), name: 'Basement', order: 0, notes: '' } },
};
const panel: Panel = {
  ...m('p'), siteId: 's', zoneId: 'z', name: 'MDP', order: 0, panelType: 'main', ratingA: 400, voltageV: 600, fedFrom: 'utility', notes: '',
  photos: {}, items: { i: { ...m('i'), number: 1, name: null, order: 1, breakerA: 20, notes: '' } },
};
const pal = Object.fromEntries(['brand', 'header', 'onHeader', 'zone', 'panel', 'warn', 'danger', 'main', 'submain', 'panelType', 'unset'].map((k) => [k, '#112233'])) as unknown as Palette;

describe('workbook via the browser bundle (phone path)', () => {
  it('writes Scope and Hierarchy sheets', async () => {
    const before = new Set(Object.getOwnPropertyNames(globalThis));
    const bundle = (await import('exceljs/dist/exceljs.bare.min.js')).default as typeof ExcelJS;
    expect(Object.getOwnPropertyNames(globalThis).filter((n) => !before.has(n) && n !== 'ExcelJS')).toEqual([]);
    const bytes = await workbookBytes({ site, plan: planExport(site, [panel]), exportedBy: 'Phone', exportedAt: new Date(0), palette: pal, missing: [] }, bundle);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes);
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Scope', 'Hierarchy']);
    expect(wb.getWorksheet('Hierarchy')!.getRow(2).getCell(2).value).toBe('MDP');
  });
});
