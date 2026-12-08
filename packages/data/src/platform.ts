// The backend surface both apps use. Web: src/platform/{claude,supabase}.ts; phone: apps/mobile.
// Bytes: a Blob on the web, a file on disk ({ uri }) on the phone.
export type Bytes = Blob | { uri: string; size: number; type?: string };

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
  upload(b: Bytes, o?: { type?: string }): Promise<{ id: string; url: string; sizeBytes: number; contentType: string }>;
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

export interface CapMap { db: DB; assets: Assets; downloads: Downloads; user: User }

/** Email/password sign-in, for backends that have their own accounts (claude.ai signs people in itself). */
export interface Auth {
  onChange(cb: (signedIn: boolean) => void): Unsub;
  signIn(email: string, password: string): Promise<void>;
  resetPassword(email: string): Promise<void>;
  signOut(): Promise<void>;
}

export interface Platform {
  name: 'claude' | 'supabase';
  use<K extends keyof CapMap>(name: K): Promise<CapMap[K] | null>;
  assetUrl(id: string): Promise<string>;
  assetBlob(id: string): Promise<Blob>;
  auth: Auth | null;
}
