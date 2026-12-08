import { Undo2 } from 'lucide-react';
import { Card } from '../components/ui';
import { useAllPanels, useSites } from '../data/hooks';
import { useSyncCounts } from '../data/sync';
import { local } from '../data/local';
import * as repo from '../data/repo';
import { useLiveQuery } from 'dexie-react-hooks';
import { captureMinutes } from '@renteknik/domain';

// PRD success metrics, measured from the data the app already holds.

export function PilotMetrics() {
  const sites = useSites() ?? [];
  const panels = useAllPanels() ?? [];
  const sync = useSyncCounts();
  const live_ = new Set(sites.map((s) => s.id));
  const ps = panels.filter((p) => live_.has(p.siteId));
  const mins = captureMinutes(ps.filter((p) => sites.find((s) => s.id === p.siteId)?.source === 'app'));
  const exported = sites.filter((s) => s.status === 'exported');
  const expPanels = ps.filter((p) => exported.some((s) => s.id === p.siteId));
  const notSetPct = expPanels.length ? Math.round((expPanels.filter((p) => p.panelType === 'unset').length / expPanels.length) * 100) : null;
  const row = (label: string, value: string, target: string, ok: boolean | null) => (
    <div><span>{label}<span className="cap block">Target: {target}</span></span><b className={ok === null ? '' : ok ? 'tx-ok' : 'tx-warn'}>{value}</b></div>
  );
  return (
    <Card title="Pilot metrics">
      <div className="rows">
        {row('Time to capture one panel', mins === null ? '—' : `${mins.toFixed(1)} min`, 'under 5 min (median, panels with 10+ breakers)', mins === null ? null : mins < 5)}
        {row('Sites scoped in the app', `${sites.filter((s) => s.source === 'app').length}`, 'all new sites', null)}
        {row('Sites imported', `${sites.filter((s) => s.source === 'import').length}`, "all active clients' folders", null)}
        {row('Photos not uploaded (this device)', `${sync.waiting + sync.failed}`, '0 when leaving site', sync.waiting + sync.failed === 0)}
        {row('Panels “Not set” on exported sites', notSetPct === null ? '—' : `${notSetPct}%`, 'under 5%', notSetPct === null ? null : notSetPct < 5)}
      </div>
    </Card>
  );
}

/** Owner only: soft-deleted sites can be brought back (PRD permissions). */
export function DeletedSites() {
  const deleted = useLiveQuery(async () => (await local.sites.toArray()).filter((s) => s.deletedAt), [], []);
  if (!deleted.length) return null;
  return (
    <Card title={`Deleted sites · ${deleted.length}`}>
      <div className="list">{deleted.map((s) => (
        <div key={s.id} className="row-link">
          <span className="grow"><b>{s.siteName}</b><span className="cap">{s.clientName} · deleted {new Date(s.deletedAt!).toLocaleDateString()}</span></span>
          <button type="button" className="btn" onClick={() => void repo.restoreSite(s.id)}><Undo2 size={18} aria-hidden />Restore</button>
        </div>
      ))}</div>
    </Card>
  );
}
