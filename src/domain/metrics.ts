import { live, type Panel } from './types';

/** Minutes from first to last item photo on panels with 10+ photographed items. Median. */
export function captureMinutes(panels: Panel[]): number | null {
  const mins = panels.flatMap((p) => {
    const t = live(p.photos).filter((ph) => ph.ownerType === 'item').map((ph) => Date.parse(ph.createdAt)).sort((a, b) => a - b);
    return t.length >= 10 ? [(t.at(-1)! - t[0]!) / 60000] : [];
  }).sort((a, b) => a - b);
  return mins.length ? mins[Math.floor(mins.length / 2)]! : null;
}
