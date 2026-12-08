// Stored shapes. Deviates from the TRD on purpose (see docs/spike-results.md):
// the platform db caps an artifact at 25,000 documents, so a site is
// 1 site doc (zones, zone photos, documents embedded as id-keyed maps)
// + 1 doc per panel (items and their photos embedded as id-keyed maps).
// db.update() merges nested objects, so editing one item never clobbers another.

export type ULID = string;
export type ISO = string;

export interface Meta {
  id: ULID;
  createdAt: ISO;
  updatedAt: ISO;
  createdBy: string;
  updatedBy: string;
  deletedAt: ISO | null;
}

export type PanelType = 'main' | 'submain' | 'panel' | 'unset';
export type OwnerType = 'zone' | 'panel' | 'item';

export interface Photo extends Meta {
  ownerType: OwnerType;
  ownerId: ULID;
  order: number;
  assetId: string | null; // original; null until uploaded
  previewAssetId: string | null;
  mime: string;
  bytes: number;
  width: number;
  height: number;
  sha256: string;
  takenAt: ISO | null;
  originalFilename: string | null;
  caption: string | null;
}

export interface Zone extends Meta {
  name: string;
  order: number;
  notes: string;
}

export interface SiteDocument extends Meta {
  filename: string;
  mime: string;
  bytes: number;
  assetId: string | null;
  sourcePath: string | null;
}

export interface Site extends Meta {
  clientName: string;
  siteName: string;
  address: string | null;
  notes: string;
  source: 'app' | 'import';
  importedFrom: string | null;
  status: 'scoping' | 'ready' | 'exported';
  lastExportedAt: ISO | null;
  zones: Record<ULID, Zone>;
  photos: Record<ULID, Photo>; // zone photos
  docs: Record<ULID, SiteDocument>;
}

export interface Item extends Meta {
  number: number;
  name: string | null;
  order: number;
  breakerA: number | null;
  notes: string;
}

export interface Panel extends Meta {
  siteId: ULID;
  zoneId: ULID;
  name: string;
  order: number;
  panelType: PanelType;
  ratingA: number | null;
  voltageV: number | null;
  fedFrom: 'utility' | ULID | null;
  notes: string;
  items: Record<ULID, Item>;
  photos: Record<ULID, Photo>; // panel + item photos
}

export const live = <T extends { deletedAt: ISO | null }>(m: Record<string, T>): T[] =>
  Object.values(m).filter((x) => !x.deletedAt);

export const itemLabel = (i: Pick<Item, 'name' | 'number'>) => i.name?.trim() || `Item ${i.number}`;
