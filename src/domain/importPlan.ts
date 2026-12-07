// Pure folder → site mapping (PRD E2–E5, TRD "Folder import"). Nothing is written here.
// Depth under the site folder: 0 → zone "General", 1 zone, 2 panel, 3 item, 4+ flattened into the item.

export interface FileRef<T = unknown> { path: string[]; size: number; file: T } // path[0] = site folder
export interface PItem<T> { name: string; photos: FileRef<T>[] }
export interface PPanel<T> { name: string; photos: FileRef<T>[]; items: PItem<T>[] }
export interface PZone<T> { name: string; photos: FileRef<T>[]; panels: PPanel<T>[] }
export type SkipReason = 'system' | 'unsupported' | 'too_large';
export type WarnCode = 'too_deep' | 'duplicate_site' | 'multiple_folders';
export interface ImportPlan<T = unknown> {
  folderName: string;
  siteName: string; // suffixed " (import 2)" when the name exists
  zones: PZone<T>[];
  documents: FileRef<T>[];
  skipped: { path: string; reason: SkipReason }[];
  warnings: { path: string; code: WarnCode }[];
  totals: { zones: number; panels: number; items: number; photos: number; documents: number; bytes: number };
}

export const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'gif']);
export const DOC_EXT = new Set(['pdf', 'csv', 'txt', 'json']); // what the platform stores besides images
export const MAX_BYTES = 20 * 1024 * 1024; // platform per-file cap
const SYSTEM = /^(\.ds_store|thumbs\.db|desktop\.ini)$|^~\$|^\._/i;
export const GENERAL = 'General';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const byName = <T extends { name: string }>(a: T, b: T) => collator.compare(a.name, b.name);
const byFile = (a: FileRef, b: FileRef) => collator.compare(a.path.at(-1)!, b.path.at(-1)!);
export const extOf = (name: string) => name.match(/\.([^.]+)$/)?.[1]?.toLowerCase() ?? '';

function uniqueName(name: string, existing: string[]) {
  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} (import ${n})`.toLowerCase())) return `${name} (import ${n})`;
}

export function planImport<T>(files: FileRef<T>[], existingSiteNames: string[] = []): ImportPlan<T> {
  const folderName = files[0]?.path[0] ?? 'Imported site';
  const skipped: ImportPlan['skipped'] = [];
  const warnings: ImportPlan['warnings'] = [];
  const zones = new Map<string, PZone<T>>();
  const documents: FileRef<T>[] = [];
  const deep = new Set<string>();
  const zone = (n: string) => zones.get(n) ?? zones.set(n, { name: n, photos: [], panels: [] }).get(n)!;
  const panel = (z: PZone<T>, n: string) => z.panels.find((p) => p.name === n) ?? (z.panels.push({ name: n, photos: [], items: [] }), z.panels.at(-1)!);
  const item = (p: PPanel<T>, n: string) => p.items.find((i) => i.name === n) ?? (p.items.push({ name: n, photos: [] }), p.items.at(-1)!);

  if (new Set(files.map((f) => f.path[0])).size > 1) warnings.push({ path: '', code: 'multiple_folders' });
  for (const f of files) {
    if (f.path[0] !== folderName) continue; // only the first folder; warned above
    const name = f.path.at(-1)!;
    const dirs = f.path.slice(1, -1);
    const path = f.path.join('/');
    if (SYSTEM.test(name) || dirs.some((d) => d.startsWith('.'))) { skipped.push({ path, reason: 'system' }); continue; }
    const ext = extOf(name);
    if (f.size > MAX_BYTES) { skipped.push({ path, reason: 'too_large' }); continue; }
    if (DOC_EXT.has(ext)) { documents.push(f); continue; }
    if (!IMAGE_EXT.has(ext)) { skipped.push({ path, reason: 'unsupported' }); continue; }
    if (dirs.length === 0) zone(GENERAL).photos.push(f);
    else if (dirs.length === 1) zone(dirs[0]!).photos.push(f);
    else if (dirs.length === 2) panel(zone(dirs[0]!), dirs[1]!).photos.push(f);
    else {
      if (dirs.length > 3 && !deep.has(dirs.slice(0, 4).join('/'))) { deep.add(dirs.slice(0, 4).join('/')); warnings.push({ path: [folderName, ...dirs.slice(0, 4)].join('/'), code: 'too_deep' }); }
      item(panel(zone(dirs[0]!), dirs[1]!), dirs[2]!).photos.push(f);
    }
  }

  const zs = [...zones.values()].sort(byName);
  for (const z of zs) {
    z.photos.sort(byFile);
    z.panels.sort(byName);
    for (const p of z.panels) { p.photos.sort(byFile); p.items.sort(byName); p.items.forEach((i) => i.photos.sort(byFile)); }
  }
  documents.sort(byFile);
  const siteName = uniqueName(folderName, existingSiteNames);
  if (siteName !== folderName) warnings.push({ path: folderName, code: 'duplicate_site' });

  const all = zs.flatMap((z) => [...z.photos, ...z.panels.flatMap((p) => [...p.photos, ...p.items.flatMap((i) => i.photos)])]);
  return {
    folderName, siteName, zones: zs, documents, skipped, warnings,
    totals: {
      zones: zs.length, panels: zs.reduce((n, z) => n + z.panels.length, 0), items: zs.reduce((n, z) => n + z.panels.reduce((m, p) => m + p.items.length, 0), 0),
      photos: all.length, documents: documents.length, bytes: [...all, ...documents].reduce((n, f) => n + f.size, 0),
    },
  };
}
