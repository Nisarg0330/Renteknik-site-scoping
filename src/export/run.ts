import { local } from '../data/local';
import { markExported, PART_BYTES, preflight } from '../data/repo';
import { splitParts, type ExportPhoto } from '@renteknik/domain';
import { segment } from '@renteknik/domain';
import { live, type Panel, type Site } from '@renteknik/domain';
import { assetBlob, use } from '../platform';
export { PART_BYTES, preflight } from '../data/repo';
import { buildWorkbook, PALETTE_KEYS, type MissingPhoto, type Palette } from './workbook';

const palette = (): Palette => {
  const cs = getComputedStyle(document.documentElement);
  return Object.fromEntries(Object.entries(PALETTE_KEYS).map(([k, v]) => [k, cs.getPropertyValue(v)])) as unknown as Palette;
};

async function save(filename: string, data: Blob) {
  const d = await use('downloads');
  if (d) { await d.save({ filename, data }); return; }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(data), download: filename }); // outside claude.ai (local dev)
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

async function original(p: ExportPhoto): Promise<Blob | null> {
  const row = await local.blobs.get(p.photo.id);
  if (row?.original) return row.original as Blob; // web: always a Blob
  if (!p.photo.assetId) return null;
  return assetBlob(p.photo.assetId);
}

export interface Progress { step: string; done: number; total: number }

/** F1–F6. Returns the file names saved. */
export async function runExport(site: Site, panels: Panel[], withPhotos: boolean, exportedBy: string, onProgress: (p: Progress) => void): Promise<string[]> {
  const { plan } = await preflight(site, panels);
  const missing: MissingPhoto[] = [];
  const blobs = new Map<string, Blob>(); // ponytail: originals for one part are fetched before zipping (≤1 GB held); stream per entry if Safari runs out of memory

  onProgress({ step: 'Building workbook', done: 0, total: 1 });
  if (!withPhotos) {
    const wb = await buildWorkbook({ site, plan, exportedBy, exportedAt: new Date(), palette: palette(), missing });
    await save(plan.workbookName, wb);
    await markExported(site);
    return [plan.workbookName];
  }

  // Fetch first so the workbook can list what could not be included.
  const ok: ExportPhoto[] = [];
  for (const [i, p] of plan.photos.entries()) {
    onProgress({ step: 'Collecting photos', done: i, total: plan.photos.length });
    const b = await original(p).catch(() => null);
    if (b) { blobs.set(p.photo.id, b); ok.push(p); } else missing.push({ file: p.name, reason: p.photo.assetId ? 'Download failed' : 'Not uploaded yet from the device that took it' });
  }
  const wb = await buildWorkbook({ site, plan, exportedBy, exportedAt: new Date(), palette: palette(), missing });
  const docs = live(site.docs).filter((d) => d.assetId);

  const { downloadZip } = await import('client-zip');
  const parts = splitParts(ok, PART_BYTES);
  const names: string[] = [];
  for (const [n, part] of parts.entries()) {
    onProgress({ step: parts.length > 1 ? `Zipping part ${n + 1} of ${parts.length}` : 'Zipping', done: n, total: parts.length });
    const entries: { name: string; input: Blob | Response }[] = n === 0 ? [{ name: `${plan.root}/${plan.workbookName}`, input: wb }] : [];
    if (n === 0) for (const d of docs) entries.push({ name: `${plan.root}/Documents/${segment(d.filename.replace(/\.[^.]+$/, ''))}.${d.filename.split('.').pop()}`, input: await assetBlob(d.assetId!) });
    for (const p of part) entries.push({ name: p.path, input: blobs.get(p.photo.id)! });
    const zip = await downloadZip(entries).blob();
    const name = parts.length > 1 ? `${plan.root}-part${n + 1}of${parts.length}.zip` : `${plan.root}.zip`;
    onProgress({ step: `Saving ${name}`, done: n, total: parts.length });
    await save(name, zip);
    names.push(name);
    for (const p of part) blobs.delete(p.photo.id);
  }
  await markExported(site);
  return names;
}

