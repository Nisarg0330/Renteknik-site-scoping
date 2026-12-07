import { ArrowRight, RefreshCw, FileText } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button, Card, EmptyState, StatusChip } from '../components/ui';
import { href, type Route } from '../app/router';
import { useViewer } from '../app/viewer';
import { DeletedSites, PilotMetrics } from './metrics';
import { auth, BACKEND } from '../platform';
import { retryFailed, useEngine, useSyncCounts, useSyncStatus } from '../data/sync';

// Phase 0 placeholders (DESIGN.pdf build order step 1). Real screens replace these phase by phase.

export function PhaseCard() {
  return (
    <Card tone="sunken" title="Phase 0 · platform check" action={<a className="btn" href={href('dev', 'platform')}>Open<ArrowRight size={18} strokeWidth={1.75} aria-hidden /></a>}>
      <p className="cap">Run it on an iPhone, an Android phone and a laptop before Phase 1 starts (gate G0).</p>
    </Card>
  );
}

const PLACEHOLDER: Partial<Record<Route['name'], [string, LucideIcon, string]>> = {
};

export function Placeholder({ route }: { route: Route }) {
  const [title, Icon, text] = PLACEHOLDER[route.name] ?? ['Not found', FileText, 'This screen does not exist.'];
  return (
    <>
      {'siteId' in route && <nav className="crumbs" aria-label="Breadcrumb"><a href={href('sites')}>Sites</a>›<span>Site</span></nav>}
      <div className="head"><h1>{title}</h1></div>
      <Card><EmptyState icon={Icon} title="Coming in a later phase" text={text} /></Card>
    </>
  );
}

export function Sync() {
  const st = useSyncStatus();
  const c = useSyncCounts();
  const e = useEngine();
  const chip = st.kind === 'synced' ? <StatusChip tone="ok">● Synced</StatusChip> : st.kind === 'issue' ? <StatusChip tone="danger">Sync issue</StatusChip>
    : st.kind === 'offline' ? <StatusChip tone="muted">Offline</StatusChip> : st.kind === 'local' ? <StatusChip tone="warn">Not connected</StatusChip> : <StatusChip tone="warn">Syncing</StatusChip>;
  return (
    <>
      <div className="head"><h1>Sync</h1>{(c.failed > 0 || c.poisoned > 0) && <Button variant="primary" icon={RefreshCw} onClick={() => void retryFailed()}>Retry failed</Button>}</div>
      <Card title="This device" action={chip}>
        <div className="rows">
          <div><span>Photos waiting</span><b>{c.waiting}</b></div>
          <div><span>Records waiting</span><b>{c.outbox}</b></div>
          <div><span>Failed uploads</span><b>{c.failed}</b></div>
          <div><span>Rejected changes</span><b>{c.poisoned}</b></div>
          <div><span>Last update from others</span><span>{e.lastPullAt ? new Date(e.lastPullAt).toLocaleTimeString() : '—'}</span></div>
          {e.lastError && <div><span>Last error</span><span className="d">{e.lastError}</span></div>}
        </div>
      </Card>
      {c.failedRows.length > 0 && (
        <Card title="Failed uploads">
          <div className="rows">{c.failedRows.map((r) => <div key={r.photoId}><span>{new Date(r.createdAt).toLocaleString()}</span><span className="d">{r.error}</span></div>)}</div>
        </Card>
      )}
      <Card tone="sunken"><p className="cap">Keep the app open to finish uploads. iPhones do not upload in the background. Photos stay on this device until they are uploaded.</p></Card>
    </>
  );
}

export function Settings() {
  const v = useViewer();
  return (
    <>
      <div className="head"><h1>Settings</h1></div>
      <Card title="Profile">
        <div className="rows">
          <div><span>Name</span><span>{v?.name || '—'}</span></div>
          <div><span>Access</span><span>{v ? (v.isOwner ? 'Owner' : v.canEdit ? 'Editor' : 'Contributor') : '—'}</span></div>
          <div><span>App version</span><span>1.0 · Pilot{BACKEND === 'supabase' ? ' · Supabase' : ''}</span></div>
        </div>
        {BACKEND === 'supabase' && <div className="acts"><Button onClick={() => void auth().then((x) => x?.signOut())}>Sign out</Button></div>}
      </Card>
      <a className="card row-link" href={href('help')}><span className="grow"><b>Getting started guide</b><span className="cap">Install, the two rules, capture, export, import</span></span><ArrowRight size={18} aria-hidden /></a>
      {(!v || v.canEdit || v.isOwner) && <PilotMetrics />}
      {(!v || v.isOwner) && <DeletedSites />}
      <PhaseCard />
    </>
  );
}
