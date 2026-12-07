import { describe, expect, it } from 'vitest';
import { planExport, splitParts } from './exportPlan';
import type { Item, Meta, Panel, Photo, Site, Zone } from './types';

const m = (id: string): Meta => ({ id, createdAt: '', updatedAt: '', createdBy: '', updatedBy: '', deletedAt: null });
const ph = (id: string, ownerId: string, order: number, mime = 'image/jpeg'): Photo => ({
  ...m(id), ownerType: 'item', ownerId, order, assetId: null, previewAssetId: null, mime, bytes: 100, width: 0, height: 0,
  sha256: '', takenAt: null, originalFilename: null, caption: null,
});
const zone = (id: string, name: string, order: number): Zone => ({ ...m(id), name, order, notes: '' });
const item = (id: string, number: number, breakerA: number | null = null, name: string | null = null): Item => ({ ...m(id), number, name, order: number, breakerA, notes: '' });

const site: Site = {
  ...m('s'), clientName: 'Acme', siteName: 'Head Office', address: null, notes: '', source: 'app', importedFrom: null, status: 'scoping',
  lastExportedAt: null, docs: {}, zones: { z1: zone('z1', 'Basement', 0), z2: zone('z2', 'Roof', 1) }, photos: { zp: ph('zp', 'z2', 1) },
};
const mdp: Panel = {
  ...m('p1'), siteId: 's', zoneId: 'z1', name: 'MDP', order: 0, panelType: 'main', ratingA: 400, voltageV: 600, fedFrom: 'utility', notes: '',
  items: { i1: item('i1', 1, 100, 'Chiller'), i2: item('i2', 2) },
  photos: { a: ph('a', 'i1', 1), b: ph('b', 'i1', 2, 'image/png'), c: ph('c', 'p1', 1), d: { ...ph('d', 'i2', 1), deletedAt: 'x' } },
};
const lp: Panel = { ...mdp, id: 'p2', name: 'LP/2', panelType: 'unset', ratingA: null, voltageV: null, fedFrom: 'p1', items: {}, photos: { e: ph('e', 'p2', 1) } };

describe('export plan (golden)', () => {
  const plan = planExport(site, [mdp, lp]);

  it('scope rows: zone → panels → items, in order', () => {
    expect(plan.scope.map((r) => [r.rowType, r.zone, r.panel, r.item, r.panelType, r.fedFrom, r.breakerA, r.photoFiles])).toEqual([
      ['Zone', 'Basement', '', '', '', '', null, ''],
      ['Panel', 'Basement', 'MDP', '', 'Main', 'Utility', null, 'Basement-MDP-1.jpg'],
      ['Item', 'Basement', 'MDP', 'Chiller', '', '', 100, 'Basement-MDP-Item_1-1.jpg; Basement-MDP-Item_1-2.png'],
      ['Item', 'Basement', 'MDP', 'Item 2', '', '', null, ''],
      ['Panel', 'Basement', 'LP/2', '', 'Not set', 'MDP', null, 'Basement-LP_2-1.jpg'],
      ['Zone', 'Roof', '', '', '', '', null, 'Roof-1.jpg'],
    ]);
  });

  it('zip paths are foldered by zone and match the sheet', () => {
    expect(plan.workbookName).toBe('Head_Office-Scope.xlsx');
    expect(plan.photos.map((p) => p.path)).toEqual([
      'Head_Office/Photos/Basement/Basement-MDP-1.jpg',
      'Head_Office/Photos/Basement/Basement-MDP-Item_1-1.jpg',
      'Head_Office/Photos/Basement/Basement-MDP-Item_1-2.png',
      'Head_Office/Photos/Basement/Basement-LP_2-1.jpg',
      'Head_Office/Photos/Roof/Roof-1.jpg',
    ]);
  });

  it('hierarchy: MDP, its breakers, then LP/2 nested', () => {
    expect(plan.hierarchy.map((r) => [r.depth, r.level, r.item ? r.item.number : r.panel.name])).toEqual([
      [0, 'Main', 'MDP'], [1, 'Breaker', 1], [1, 'Breaker', 2], [1, 'Not set', 'LP/2'],
    ]);
  });

  it('splits into parts by size', () => {
    const x = (bytes: number) => ({ photo: { bytes } });
    expect(splitParts([x(60), x(50), x(40), x(200)], 100).map((p) => p.length)).toEqual([1, 2, 1]);
  });
});
