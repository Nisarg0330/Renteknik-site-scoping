import { describe, expect, it } from 'vitest';
import { planImport, type FileRef } from './importPlan';

const f = (p: string, size = 10): FileRef<string> => ({ path: p.split('/'), size, file: p });

// Fixture shaped like a real master-folder site.
const files = [
  'Acme HQ/overview.jpg',
  'Acme HQ/SLD.pdf',
  'Acme HQ/Quote.xlsx',
  'Acme HQ/.DS_Store',
  'Acme HQ/Basement/room.JPG',
  'Acme HQ/Basement/MDP/front.jpg',
  'Acme HQ/Basement/MDP/Ckt 10/a.jpg',
  'Acme HQ/Basement/MDP/Ckt 2/b.heic',
  'Acme HQ/Basement/MDP/Ckt 2/c.jpg',
  'Acme HQ/Basement/MDP/Ckt 2/old/deeper/d.jpg',
  'Acme HQ/Basement/LP-1/~$lock.jpg',
  'Acme HQ/Roof/RTU/x.png',
].map((p) => f(p));

describe('import plan', () => {
  const plan = planImport([...files, f('Acme HQ/Roof/huge.jpg', 21 * 1024 * 1024)], ['acme hq']);

  it('maps depth to zone / panel / item, natural order', () => {
    expect(plan.zones.map((z) => [z.name, z.photos.length, z.panels.map((p) => [p.name, p.photos.length, p.items.map((i) => [i.name, i.photos.length])])])).toEqual([
      ['Basement', 1, [['MDP', 1, [['Ckt 2', 3], ['Ckt 10', 1]]]]],
      ['General', 1, []],
      ['Roof', 0, [['RTU', 1, []]]],
    ]);
  });

  it('documents, skipped files and warnings', () => {
    expect(plan.documents.map((d) => d.file)).toEqual(['Acme HQ/SLD.pdf']);
    expect(plan.skipped).toEqual([
      { path: 'Acme HQ/Quote.xlsx', reason: 'unsupported' },
      { path: 'Acme HQ/.DS_Store', reason: 'system' },
      { path: 'Acme HQ/Basement/LP-1/~$lock.jpg', reason: 'system' },
      { path: 'Acme HQ/Roof/huge.jpg', reason: 'too_large' },
    ]);
    expect(plan.warnings).toEqual([
      { path: 'Acme HQ/Basement/MDP/Ckt 2/old', code: 'too_deep' },
      { path: 'Acme HQ', code: 'duplicate_site' },
    ]);
    expect(plan.siteName).toBe('Acme HQ (import 2)');
  });

  it('totals equal what the tree holds (E3)', () => {
    expect(plan.totals).toEqual({ zones: 3, panels: 2, items: 2, photos: 8, documents: 1, bytes: 90 });
  });
});
