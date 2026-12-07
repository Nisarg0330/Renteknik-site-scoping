import type { Auth, CapMap, Platform } from './types';
export type * from './types';

// Build-time backend switch: `npm run build:supabase` (VITE_BACKEND=supabase). Default: claude.ai artifact.
export const BACKEND: Platform['name'] = import.meta.env.VITE_BACKEND === 'supabase' ? 'supabase' : 'claude';

let p: Promise<Platform> | null = null;
const load = () => (p ??= BACKEND === 'supabase' ? import('./supabase').then((m) => m.platform) : import('./claude').then((m) => m.platform));

export const use = async <K extends keyof CapMap>(name: K): Promise<CapMap[K] | null> => (await load()).use(name);
export const assetUrl = async (id: string) => (await load()).assetUrl(id);
export const assetBlob = async (id: string) => (await load()).assetBlob(id);
export const auth = async (): Promise<Auth | null> => (await load()).auth;
