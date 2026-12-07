import { useEffect, useState } from 'react';
import { use } from '../platform/claude';

export interface Viewer { name: string; avatarUrl: string; isOwner: boolean; canEdit: boolean }

let cached: Promise<Viewer | null> | null = null;
const load = () => (cached ??= use('user').then((u) => u?.me() ?? null));

/** The signed-in person; null until known or when not on claude.ai. Store ids, never names. */
export function useViewer(): Viewer | null {
  const [v, setV] = useState<Viewer | null>(null);
  useEffect(() => { void load().then(setV); }, []);
  return v;
}

export function useOnline(): boolean {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    addEventListener('online', up); addEventListener('offline', down);
    return () => { removeEventListener('online', up); removeEventListener('offline', down); };
  }, []);
  return on;
}
