import { live, type Photo } from '@renteknik/domain';

export const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;
export const ownPhotos = (photos: Record<string, Photo>, ownerId: string) => live(photos).filter((p) => p.ownerId === ownerId).sort(byOrder);

// TODO(design): CONFIRM — amp presets (same as the web)
export const BREAKER_PRESETS = [15, 20, 30, 40, 60, 100] as const;
export const RATING_PRESETS = [100, 200, 400, 600, 800] as const;
