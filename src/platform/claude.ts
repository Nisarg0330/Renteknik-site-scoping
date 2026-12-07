// The only file that touches the claude.ai runtime. Swap this for a
// SharePoint/Power Apps adapter if the platform route is abandoned.
// Types are the slice of the runtime contract (0.2.103) we actually use.

export type Unsub = () => void;
export interface DocSnap { id: string; exists: boolean; data(): Record<string, unknown> | undefined; metadata: { fromCache: boolean; hasPendingWrites: boolean } }
export interface QuerySnap { docs: DocSnap[]; size: number; metadata: DocSnap['metadata'] }
export interface DocRef {
  id: string; path: string;
  get(): Promise<DocSnap>;
  set(d: Record<string, unknown>): Promise<void>;
  update(d: Record<string, unknown>): Promise<void>;
  delete(): Promise<void>;
  onSnapshot(next: (s: DocSnap) => void, err?: (e: PlatformError) => void): Unsub;
  collection(path: string): CollRef;
}
export interface Query {
  where(f: string, op: string, v: unknown): Query;
  orderBy(f: string, dir?: 'asc' | 'desc'): Query;
  limit(n: number): Query;
  get(): Promise<QuerySnap>;
  onSnapshot(next: (s: QuerySnap) => void, err?: (e: PlatformError) => void): Unsub;
}
export interface CollRef extends Query { path: string; doc(id?: string): DocRef }
export interface DB { doc(p: string): DocRef; collection(p: string): CollRef }

export interface Assets {
  upload(b: Blob, o?: { type?: string }): Promise<{ id: string; url: string; sizeBytes: number; contentType: string }>;
  list(): Promise<{ assets: { id: string; sizeBytes: number }[]; usage: { files: number; bytes: number; maxFiles: number; maxBytes: number } }>;
  delete(ref: string): Promise<{ deleted: boolean }>;
}
export interface Downloads { save(r: { filename: string; data: Blob | string }): Promise<{ status: 'saved' | 'delivered' }> }
export interface User {
  me(): Promise<{ id: string | null; name: string; avatarUrl: string; isOwner: boolean; canEdit: boolean }>;
  id(): Promise<string | null>;
  isOwner(): Promise<boolean>;
  canEdit(): Promise<boolean>;
  can(name: string): Promise<boolean | null>;
}
export interface PlatformError { code: string; message: string }

interface CapMap { db: DB; assets: Assets; downloads: Downloads; user: User }
type Use = <K extends keyof CapMap>(name: K) => Promise<CapMap[K] | null>;

/** Resolves a capability or null (not hosted on claude.ai, not granted, signed out). */
export async function use<K extends keyof CapMap>(name: K): Promise<CapMap[K] | null> {
  // window.claude may be injected after our first run; give it up to 10 s.
  for (let t = 0; t < 40; t++) {
    const c = (window as unknown as { claude?: { use: Use } }).claude;
    if (c?.use) return c.use(name).catch(() => null);
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

/** URL for an uploaded asset id; valid from every version of the artifact. */
export const blobUrl = (assetId: string) => `/_blob/${assetId}`;
