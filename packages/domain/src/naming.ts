/** Filesystem-safe segment: Windows-illegal + control chars → _, spaces → _, max 60 chars. */
export function segment(s: string): string {
  const t = s
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 60)
    .replace(/[. ]+$/, ''); // Windows rejects trailing dots/spaces
  return t || '_';
}

/** Extension from the stored type first (a HEIC converted to JPEG keeps its .HEIC filename), else from the name. */
export function extFor(mime: string, filename?: string | null): string {
  const byMime = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif', 'image/heic': 'heic', 'application/pdf': 'pdf' } as Record<string, string>)[mime];
  if (byMime) return byMime;
  const fromName = filename?.match(/\.([a-z0-9]{2,5})$/i)?.[1]?.toLowerCase();
  return fromName === 'jpeg' ? 'jpg' : fromName ?? 'bin';
}

/** {Zone}-{Panel}-Item_{n}-{k}, {Zone}-{Panel}-{k} or {Zone}-{k}, without extension. */
export function photoBase(zone: string, panel: string | null, itemNumber: number | null, k: number): string {
  const parts = [segment(zone)];
  if (panel !== null) parts.push(segment(panel));
  if (itemNumber !== null) parts.push(`Item_${itemNumber}`);
  parts.push(String(k));
  return parts.join('-');
}

/** Returns a function that makes each name unique (case-insensitive) by appending _2, _3 … before the extension. */
export function uniquifier() {
  const used = new Set<string>();
  return (base: string, ext: string) => {
    let name = `${base}.${ext}`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base}_${n}.${ext}`;
    used.add(name.toLowerCase());
    return name;
  };
}

/** Excel formula-injection guard: cells starting with = + - @ get a leading '. */
export const safeCell = (s: string) => (/^[=+\-@]/.test(s) ? `'${s}` : s);
