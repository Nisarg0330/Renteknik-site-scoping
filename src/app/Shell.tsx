import type { ReactNode } from 'react';
import { Bell, ChevronLeft, LayoutGrid, MapPin, RefreshCw, Settings } from 'lucide-react';
import { IconButton, Toaster } from '../components/ui';
import { href, parentOf, type Route } from './router';
import { useViewer } from './viewer';
import { useSyncStatus, type SyncStatus } from '../data/sync';
import { useBackHref } from '../screens/capture';

// TODO(design): CONFIRM — drawn approximation of the Renteknik mark; swap for the official SVG.
export const Logo = () => (
  <span className="logo-tile" aria-label="Renteknik">
    <svg viewBox="0 0 32 32" aria-hidden>
      <path d="M12 4h14v10h-6V9h-8z" fill="var(--logo-a)" />
      <path d="M20 28H6V18h6v5h8z" fill="var(--logo-b)" />
    </svg>
  </span>
);

const BADGE: Record<SyncStatus['kind'], [string, string]> = {
  synced: ['', 'Synced'], saving: ['waiting', 'Saving'], waiting: ['waiting', 'Waiting'], offline: ['offline', 'Offline'], issue: ['issue', 'Sync issue'], local: ['offline', 'This device only'],
};
export function SyncBadge({ compact }: { compact?: boolean }) {
  const st = useSyncStatus();
  const [cls, label] = BADGE[st.kind];
  const text = 'n' in st && st.n && st.kind !== 'saving' ? `${label} · ${st.n}` : label;
  return (
    <a className={`sync ${cls}`} href={href('sync')} aria-label={`Sync status: ${text}`}>
      <i aria-hidden />
      {!compact && text}
      {compact && <span className="sr">{text}</span>}
    </a>
  );
}

const DESK_NAV = [['Dashboard', '', 'dashboard'], ['Sites', 'sites', 'sites'], ['Import', 'import', 'import'], ['Help', 'help', 'help']] as const;
const TABS = [['Dashboard', '', LayoutGrid, 'dashboard'], ['Sites', 'sites', MapPin, 'sites'], ['Sync', 'sync', RefreshCw, 'sync'], ['Settings', 'settings', Settings, 'settings']] as const;
const SITE_ROUTES = ['site', 'hierarchy', 'export', 'zone', 'panel', 'item'];
const section = (r: Route) => (SITE_ROUTES.includes(r.name) ? 'sites' : r.name);

export function Shell({ route, title, children }: { route: Route; title: string; children: ReactNode }) {
  const viewer = useViewer();
  const here = section(route);
  const dataBack = useBackHref(route as never);
  const back = dataBack ?? parentOf(route);
  const st = useSyncStatus();
  return (
    <>
      <header className="topbar">
        <a className="ident" href={href()}>
          <Logo />
          <span><b>Site Scoping</b><span className="cap">Scope. Capture. Export.</span></span>
        </a>
        <nav className="navpills" aria-label="Main">
          {DESK_NAV.map(([label, path, key]) => (
            <a key={key} href={path ? href(path) : href()} aria-current={here === key ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <div className="right">
          <SyncBadge />
          <IconButton icon={Settings} label="Settings" onClick={() => (location.hash = href('settings'))} />
          <IconButton icon={Bell} label="Sync issues" badge={st.kind === 'issue' ? st.n : undefined} onClick={() => (location.hash = href('sync'))} />
          {viewer && <img className="avatar" src={viewer.avatarUrl} alt={viewer.name || 'You'} />}
        </div>
      </header>

      <header className="phonebar phone">
        {back ? <a className="iconbtn" href={back} aria-label="Back"><ChevronLeft size={24} strokeWidth={1.75} /></a> : <Logo />}
        <h1>{title}</h1>
        <SyncBadge compact />
      </header>

      <main className="page">
        {'n' in st && st.n > 0 && (st.kind === 'waiting' || st.kind === 'offline') && (
          <a className="banner no-print" href={href('sync')} role="status">
            <b>{st.n} photo{st.n === 1 ? '' : 's'} only on this device.</b> Keep the app open until Synced before you leave.
          </a>
        )}
        <div className="screen" key={location.hash}>{children}</div>
      </main>

      {route.name !== 'panel' && (
        <nav className="tabbar phone" aria-label="Tabs">
          {TABS.map(([label, path, Icon, key]) => (
            <a key={key} href={path ? href(path) : href()} aria-current={here === key ? 'page' : undefined}>
              <Icon size={20} strokeWidth={1.75} aria-hidden />
              {label}
            </a>
          ))}
        </nav>
      )}
      <Toaster />
    </>
  );
}
