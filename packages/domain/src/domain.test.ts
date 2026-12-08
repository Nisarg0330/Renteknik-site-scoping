import { describe, expect, it } from 'vitest';
import { buildHierarchy } from './hierarchy';
import { photoBase, safeCell, segment, uniquifier } from './naming';
import { amps, feeder, voltage, wouldCycle } from './validate';
import type { Item, Panel, PanelType, Zone } from './types';

const meta = (id: string) => ({ id, createdAt: '', updatedAt: '', createdBy: '', updatedBy: '', deletedAt: null });
const item = (id: string, number: number, breakerA: number | null = 20): Item => ({ ...meta(id), number, name: null, order: number, breakerA, notes: '' });
const panel = (id: string, panelType: PanelType, fedFrom: string | null, ratingA: number | null, items: Item[] = []): Panel => ({
  ...meta(id), siteId: 's', zoneId: 'z', name: id, order: 0, panelType, ratingA, voltageV: 600, fedFrom, notes: '',
  items: Object.fromEntries(items.map((i) => [i.id, i])), photos: {},
});
const zones: Record<string, Zone> = { z: { ...meta('z'), name: 'Basement', order: 0, notes: '' } };
const shape = (rows: ReturnType<typeof buildHierarchy>) => rows.map((r) => `${'  '.repeat(r.depth)}${r.item ? `#${r.item.number}` : r.panel.id}`);

describe('buildHierarchy', () => {
  it('orders roots main-first, nests children sub-main before panel, items as breakers', () => {
    const rows = buildHierarchy(
      [panel('P1', 'panel', 'MDP', 100), panel('2A', 'submain', 'MDP', 400, [item('b', 2), item('a', 1)]), panel('MDP', 'main', 'utility', 1200)],
      zones,
    );
    expect(shape(rows)).toEqual(['MDP', '  2A', '    #1', '    #2', '  P1']);
    expect(rows[0]!.feederName).toBe('Utility');
    expect(rows[1]!.feederName).toBe('MDP');
  });

  it('keeps panels fed from a deleted panel or caught in a loop, flagged orphan', () => {
    const gone = { ...panel('GONE', 'main', null, 100), deletedAt: 'x' };
    const rows = buildHierarchy([gone, panel('X', 'panel', 'GONE', 50), panel('A', 'panel', 'B', 50), panel('B', 'panel', 'A', 50)], zones);
    expect(shape(rows)).toEqual(['A', '  B', 'X']);
    expect(rows.find((r) => r.panel.id === 'X')!.issues).toContain('orphan');
  });

  it('flags issues', () => {
    const rows = buildHierarchy([panel('M', 'main', null, 100), panel('S', 'unset', 'M', 200, [item('i', 1, null)])], zones);
    const s = rows.find((r) => r.panel.id === 'S' && !r.item)!;
    expect(s.issues).toEqual(expect.arrayContaining(['not_set', 'exceeds_parent']));
    expect(rows.at(-1)!.issues).toEqual(['missing_breaker']);
  });
});

describe('validate', () => {
  it('amps and voltage', () => {
    expect(amps(20).ok).toBe(true);
    expect(amps(0).ok).toBe(false);
    expect(amps(1.5).ok).toBe(false);
    expect(voltage(347)).toEqual({ ok: true });
    expect(voltage(250)).toEqual({ ok: true, warn: 'Not a standard voltage' });
  });
  it('rejects self-feed and loops', () => {
    const ps = [panel('A', 'main', 'utility', 1), panel('B', 'submain', 'A', 1), panel('C', 'panel', 'B', 1)];
    expect(wouldCycle(ps, 'A', 'A')).toBe(true);
    expect(wouldCycle(ps, 'A', 'C')).toBe(true);
    expect(wouldCycle(ps, 'C', 'A')).toBe(false);
    expect(feeder(ps, 'A', 'nope').ok).toBe(false);
  });
});

describe('naming', () => {
  it('builds location names', () => {
    expect(photoBase('Basement', 'MDP', 3, 1)).toBe('Basement-MDP-Item_3-1');
    expect(photoBase('Roof', null, null, 2)).toBe('Roof-2');
    expect(segment(' Elec: Room 1/2 ')).toBe('Elec__Room_1_2');
  });
  it('dedupes case-insensitively', () => {
    const u = uniquifier();
    expect([u('a', 'jpg'), u('A', 'jpg'), u('a', 'jpg')]).toEqual(['a.jpg', 'A_2.jpg', 'a_3.jpg']);
  });
  it('guards formulas', () => {
    expect(safeCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(safeCell('MDP')).toBe('MDP');
  });
});
