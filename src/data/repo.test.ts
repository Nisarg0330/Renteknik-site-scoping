import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { local } from './local';
import * as repo from './repo';
import { live } from '@renteknik/domain';

const jpg = (n: number) => new File([new Uint8Array([0xff, 0xd8, n])], `IMG_${n}.jpg`, { type: 'image/jpeg' });

beforeEach(async () => { await Promise.all([local.sites.clear(), local.panels.clear(), local.outbox.clear(), local.blobs.clear()]); });

describe('repo', () => {
  it('B1: 20 shots create Items 1–20, each with its photo queued, no typing', async () => {
    const site = await repo.createSite({ clientName: 'Acme', siteName: 'HQ', address: '', notes: '' });
    const zone = await repo.addZone(site.id, 'Basement');
    const panel = await repo.addPanel(site.id, zone.id, 'MDP');
    for (let i = 1; i <= 20; i++) await repo.createItemFromPhoto(panel, jpg(i));

    const p = (await local.panels.get(panel.id))!;
    expect(live(p.items).map((i) => i.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(live(p.photos).every((ph) => p.items[ph.ownerId])).toBe(true);
    expect(await local.blobs.where('state').equals('local').count()).toBe(20);
    expect(await local.outbox.count()).toBe(3 + 20); // site, zone, panel, then one write per shot
  });

  it('undo (delete item) never reuses the number and drops the unsent photo', async () => {
    const site = await repo.createSite({ clientName: 'Acme', siteName: 'HQ', address: '', notes: '' });
    const panel = await repo.addPanel(site.id, (await repo.addZone(site.id, 'Z')).id, 'P');
    const { item } = await repo.createItemFromPhoto(panel, jpg(1));
    await repo.deleteItem(panel, item.id);
    expect(await local.blobs.count()).toBe(0);
    const { item: next } = await repo.createItemFromPhoto(panel, jpg(2));
    expect(next.number).toBe(2);
  });

  it('rejects a feeder loop', async () => {
    const site = await repo.createSite({ clientName: 'Acme', siteName: 'HQ', address: '', notes: '' });
    const z = (await repo.addZone(site.id, 'Z')).id;
    const a = await repo.addPanel(site.id, z, 'A');
    const b = await repo.addPanel(site.id, z, 'B');
    await repo.updatePanel(b, { fedFrom: a.id });
    await expect(repo.updatePanel(a, { fedFrom: b.id })).rejects.toThrow('loop');
  });
});
