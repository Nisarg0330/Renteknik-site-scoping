import type { Panel, ULID } from './types';

export type Check = { ok: true; warn?: string } | { ok: false; error: string };

const ok: Check = { ok: true };

/** ratingA / breakerA: integer 1–6000 or empty. */
export function amps(v: number | null): Check {
  if (v === null) return ok;
  return Number.isInteger(v) && v >= 1 && v <= 6000 ? ok : { ok: false, error: 'Whole number 1–6000' };
}

export const STANDARD_VOLTAGES = [120, 208, 240, 347, 480, 600] as const;

export function voltage(v: number | null): Check {
  if (v === null) return ok;
  if (!Number.isInteger(v) || v < 1 || v > 1000) return { ok: false, error: 'Whole number 1–1000' };
  return (STANDARD_VOLTAGES as readonly number[]).includes(v) ? ok : { ok: true, warn: 'Not a standard voltage' };
}

export function name(v: string, siblings: string[] = [], max = 80): Check {
  const t = v.trim();
  if (!t) return { ok: false, error: 'Required' };
  if (t.length > max) return { ok: false, error: `Max ${max} characters` };
  const dup = siblings.some((s) => s.trim().toLowerCase() === t.toLowerCase());
  return dup ? { ok: true, warn: 'Name already used here' } : ok;
}

export const clientName = (v: string) => name(v, [], 120);

/**
 * Would setting panel.fedFrom = feederId create a self-feed or loop?
 * Walks up from the proposed feeder; depth cap 20 also guards corrupt data.
 */
export function wouldCycle(panels: Pick<Panel, 'id' | 'fedFrom' | 'deletedAt'>[], panelId: ULID, feederId: string | null): boolean {
  if (!feederId || feederId === 'utility') return false;
  const byId = new Map(panels.map((p) => [p.id, p]));
  let cur: string | null = feederId;
  for (let depth = 0; cur && cur !== 'utility'; depth++) {
    if (cur === panelId || depth > 20) return true;
    cur = byId.get(cur)?.fedFrom ?? null;
  }
  return false;
}

/** Feeder must be utility, empty, or a live panel in the same site that isn't itself. */
export function feeder(panels: Pick<Panel, 'id' | 'fedFrom' | 'deletedAt'>[], panelId: ULID, feederId: string | null): Check {
  if (!feederId || feederId === 'utility') return ok;
  const f = panels.find((p) => p.id === feederId);
  if (!f || f.deletedAt) return { ok: false, error: 'Feeder panel not found' };
  return wouldCycle(panels, panelId, feederId) ? { ok: false, error: 'This would create a loop' } : ok;
}
