import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { local } from './local';
import { attach, commitImport, feed, relPath } from './importer';
import { planImport, type FileRef } from '../domain/importPlan';
import { live } from '../domain/types';

const file = (p: string) => Object.assign(new File([new Uint8Array(5)], p.split('/').at(-1)!, { type: p.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg' }), { relPath: p });
const refs = (paths: string[]): FileRef<File>[] => paths.map((p) => { const f = file(p); return { path: relPath(f).split('/'), size: f.size, file: f }; });

beforeEach(async () => { await Promise.all([local.sites.clear(), local.panels.clear(), local.outbox.clear(), local.blobs.clear()]); });

describe('import commit', () => {
  it('writes the whole tree at once; counts after import equal the preview (E3)', async () => {
    const paths = ['S/a.jpg', 'S/doc.pdf', 'S/Z/z.jpg', 'S/Z/P/p.jpg', ...Array.from({ length: 12 }, (_, i) => `S/Z/P/Ckt ${i + 1}/x.jpg`)];
    const plan = planImport(refs(paths));
    const site = await commitImport(plan);

    const panels = await local.panels.where('siteId').equals(site.id).toArray();
    const s = (await local.sites.get(site.id))!;
    expect(live(s.zones).map((z) => z.name).sort()).toEqual(['General', 'Z']);
    expect(panels.map((p) => live(p.items).length)).toEqual([12]);
    expect(live(panels[0]!.items).find((i) => i.number === 2)?.name).toBe('Ckt 2'); // natural order
    expect(live(s.photos).length + live(panels[0]!.photos).length).toBe(plan.totals.photos);
    expect(live(s.docs).map((d) => d.filename)).toEqual(['doc.pdf']);
    expect(await local.blobs.count()).toBe(plan.totals.photos + 1);
    expect(s.source).toBe('import');
  });

  it('feeds at most 10 originals at a time, and resumes when the folder is re-selected', async () => {
    const paths = Array.from({ length: 15 }, (_, i) => `S/Z/P/I/${i}.jpg`);
    const plan = planImport(refs(paths));
    await commitImport(plan);
    expect(await feed()).toBe(10);
    expect(await feed()).toBe(0); // queue full
    expect(await local.blobs.where('state').equals('pending').count()).toBe(5);
    // a reload loses File handles; re-selecting the folder matches by path + size
    expect(await attach(refs(paths).map((r) => r.file))).toBe(5);
  });
});
