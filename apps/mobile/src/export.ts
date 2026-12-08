// F1–F6 on the phone: same plan and workbook as the web (packages/data), zipped with fflate straight
// to a file (photos never all in memory), then handed to the share sheet (Files, OneDrive, SharePoint, mail).
import { markExported, preflight, workbookBytes, type MissingPhoto, type Palette } from '@renteknik/data';
import { live, newId, segment, splitParts, type ExportPhoto, type Panel, type Site } from '@renteknik/domain';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Zip, ZipPassThrough } from 'fflate';
import { backend, q, uriOf } from './data';
import { light } from './theme.gen';

export { mb, PART_BYTES, preflight } from '@renteknik/data';
import { PART_BYTES } from '@renteknik/data';

// ExcelJS's 'bare' bundle: the full one installs core-js, which replaces Hermes's Promise and breaks the app.
// Loaded only when an export runs.
const excel = async () => (await import('exceljs/dist/exceljs.bare.min.js')).default;
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const palette: Palette = {
  brand: light.xlBrand, header: light.xlHeader, onHeader: light.xlOnHeader, zone: light.xlZone, panel: light.xlPanel, warn: light.xlWarn,
  danger: light.xlDanger, main: light.xlMain, submain: light.xlSubmain, panelType: light.xlPanelType, unset: light.xlUnset,
};

export interface Progress { step: string; done: number; total: number }

/** The photo's original as a file on this phone: kept locally, or downloaded into `dir`. */
async function original(p: ExportPhoto, dir: Directory): Promise<File | null> {
  const local = uriOf((await q.blob(p.photo.id))?.original);
  if (local && new File(local).exists) return new File(local);
  if (!p.photo.assetId) return null;
  return File.downloadFileAsync(await backend.assetUrl(p.photo.assetId), new File(dir, `${newId()}.bin`));
}

/** Streams entries into a zip file; each entry's bytes are read only when it is written. */
async function writeZip(dest: File, entries: { name: string; file: File }[]) {
  dest.create();
  const h = dest.open();
  let failed: unknown = null;
  const done = new Promise<void>((res, rej) => {
    const zip = new Zip((err, chunk, final) => {
      if (err || failed) { failed ??= err; return; }
      try { h.writeBytesSync(chunk); } catch (e) { failed = e; }
      if (final) (failed ? rej(failed) : res());
    });
    void (async () => {
      try {
        for (const e of entries) {
          const f = new ZipPassThrough(e.name); // photos, xlsx and PDFs are already compressed
          zip.add(f);
          f.push(await e.file.bytes(), true);
        }
        zip.end();
      } catch (e) { failed = e; rej(e); }
    })();
  });
  try { await done; } finally { h.close(); }
}

/** Returns the files shared. */
export async function runExport(site: Site, panels: Panel[], withPhotos: boolean, exportedBy: string, onProgress: (p: Progress) => void): Promise<string[]> {
  const { plan } = await preflight(site, panels);
  const dir = new Directory(Paths.cache, 'export', newId());
  dir.create({ intermediates: true });
  const missing: MissingPhoto[] = [];
  const share = async (f: File, mimeType: string) => {
    if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(f.uri, { mimeType, dialogTitle: f.name });
  };
  try {
    onProgress({ step: 'Building workbook', done: 0, total: 1 });
    if (!withPhotos) {
      const wb = new File(dir, plan.workbookName);
      wb.create();
      await wb.write(new Uint8Array(await workbookBytes({ site, plan, exportedBy, exportedAt: new Date(), palette, missing }, await excel())));
      await share(wb, XLSX);
      await markExported(site);
      return [plan.workbookName];
    }

    const ok: { p: ExportPhoto; file: File }[] = [];
    for (const [i, p] of plan.photos.entries()) {
      onProgress({ step: 'Collecting photos', done: i, total: plan.photos.length });
      const file = await original(p, dir).catch(() => null);
      if (file) ok.push({ p, file });
      else missing.push({ file: p.name, reason: p.photo.assetId ? 'Download failed' : 'Not uploaded yet from the device that took it' });
    }
    const wb = new File(dir, plan.workbookName);
    wb.create();
    await wb.write(new Uint8Array(await workbookBytes({ site, plan, exportedBy, exportedAt: new Date(), palette, missing }, await excel())));
    const docs: { name: string; file: File }[] = [];
    for (const d of live(site.docs).filter((x) => x.assetId)) {
      const file = await File.downloadFileAsync(await backend.assetUrl(d.assetId!), new File(dir, `${newId()}.bin`)).catch(() => null);
      if (file) docs.push({ name: `${plan.root}/Documents/${segment(d.filename.replace(/\.[^.]+$/, ''))}.${d.filename.split('.').pop()}`, file });
    }

    const parts = splitParts(ok.map((x) => ({ ...x, photo: x.p.photo })), PART_BYTES);
    const names: string[] = [];
    for (const [n, part] of parts.entries()) {
      const name = parts.length > 1 ? `${plan.root}-part${n + 1}of${parts.length}.zip` : `${plan.root}.zip`;
      onProgress({ step: parts.length > 1 ? `Zipping part ${n + 1} of ${parts.length}` : 'Zipping', done: n, total: parts.length });
      const entries = [
        ...(n === 0 ? [{ name: `${plan.root}/${plan.workbookName}`, file: wb }, ...docs] : []),
        ...part.map((x) => ({ name: x.p.path, file: x.file })),
      ];
      const zip = new File(dir, name);
      await writeZip(zip, entries);
      onProgress({ step: `Sharing ${name}`, done: n, total: parts.length });
      await share(zip, 'application/zip');
      names.push(name);
    }
    await markExported(site);
    return names;
  } finally {
    // ponytail: the share sheet has finished reading by now on iOS and Android; if a target app reads later, delay this.
    try { dir.delete(); } catch { /* already gone */ }
  }
}
