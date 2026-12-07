// claude.ai runtime adapter: the only file that touches window.claude.
// Types are the slice of the runtime contract (0.2.103) we actually use.
import type { CapMap, Platform } from './types';

type Use = <K extends keyof CapMap>(name: K) => Promise<CapMap[K] | null>;

/** Resolves a capability or null (not hosted on claude.ai, not granted, signed out). */
async function use<K extends keyof CapMap>(name: K): Promise<CapMap[K] | null> {
  // window.claude may be injected after our first run; give it up to 10 s.
  for (let t = 0; t < 40; t++) {
    const c = (window as unknown as { claude?: { use: Use } }).claude;
    if (c?.use) return c.use(name).catch(() => null);
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

/** URL for an uploaded asset id; valid from every version of the artifact. */
const url = (assetId: string) => `/_blob/${assetId}`;

export const platform: Platform = {
  name: 'claude',
  use,
  assetUrl: async (id) => url(id),
  assetBlob: async (id) => { const r = await fetch(url(id)); if (!r.ok) throw new Error(`Download failed (${r.status})`); return r.blob(); },
  auth: null,
};
