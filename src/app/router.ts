import { useEffect, useState } from 'react';

// Hash routes per DESIGN.pdf screen map. Note: claude.ai only mirrors a plain
// #name into the address bar, so deep links (#/sites/…) work inside the app
// but are not shareable as URLs.
export type Route =
  | { name: 'dashboard' }
  | { name: 'sites' }
  | { name: 'site'; siteId: string; tab: 'zones' | 'documents' | 'notes' }
  | { name: 'hierarchy'; siteId: string }
  | { name: 'export'; siteId: string }
  | { name: 'zone'; siteId: string; zoneId: string }
  | { name: 'panel'; siteId: string; panelId: string }
  | { name: 'item'; siteId: string; itemId: string }
  | { name: 'import' }
  | { name: 'sync' }
  | { name: 'settings' }
  | { name: 'help' }
  | { name: 'platform' };

export function parse(hash: string): Route {
  const p = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c, d] = p;
  if (a === 'sites' && b) {
    if (c === 'hierarchy') return { name: 'hierarchy', siteId: b };
    if (c === 'export') return { name: 'export', siteId: b };
    if (c === 'documents' || c === 'notes') return { name: 'site', siteId: b, tab: c };
    if (c === 'zones' && d) return { name: 'zone', siteId: b, zoneId: d };
    if (c === 'panels' && d) return { name: 'panel', siteId: b, panelId: d };
    if (c === 'items' && d) return { name: 'item', siteId: b, itemId: d };
    return { name: 'site', siteId: b, tab: 'zones' };
  }
  if (a === 'sites') return { name: 'sites' };
  if (a === 'import' || a === 'sync' || a === 'settings' || a === 'help') return { name: a };
  if (a === 'dev' && b === 'platform') return { name: 'platform' };
  return { name: 'dashboard' };
}

/** Builds an href from path segments: href('sites', id, 'export') → '#/sites/<id>/export'. */
export const href = (...segs: string[]) => '#/' + segs.map(encodeURIComponent).join('/');

export function useRoute(): Route {
  const [r, setR] = useState(() => parse(location.hash));
  useEffect(() => {
    const on = () => { setR(parse(location.hash)); window.scrollTo(0, 0); };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return r;
}

/** One level up, for the phone back chevron. */
export function parentOf(r: Route): string | null {
  switch (r.name) {
    case 'dashboard': case 'sites': case 'sync': case 'settings': return null;
    case 'site': return href('sites');
    case 'hierarchy': case 'export': case 'zone': return href('sites', r.siteId);
    case 'panel': case 'item': return href('sites', r.siteId); // TODO: zone/panel once records exist
    case 'platform': return href('settings');
    default: return href();
  }
}
