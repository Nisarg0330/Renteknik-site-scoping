import { useId, useState } from 'react';
import { ChevronRight, Download, FolderInput, Layers, MapPin, Plus, Search, Trash2 } from 'lucide-react';
import { Button, Card, EmptyState, StatusChip, toast } from '../components/ui';
import { Confirm, NameSheet, Sheet, TextField } from '../components/fields';
import { counts, lastUpdated, useAllPanels, usePanels, useSite, useSites, useWaitingCount } from '../data/hooks';
import * as repo from '../data/repo';
import { clientName, name as nameCheck } from '@renteknik/domain';
import { live, type Panel, type Site } from '@renteknik/domain';
import { href } from '../app/router';
import { useViewer } from '../app/viewer';
import { PhaseCard } from './screens';
import { DocumentsTab } from './office';

const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};

export function NewSiteSheet({ onClose }: { onClose: () => void }) {
  const [f, setF] = useState({ clientName: '', siteName: '', address: '', notes: '' });
  const ids = [useId(), useId(), useId()];
  const ok = clientName(f.clientName).ok && f.clientName.trim() && nameCheck(f.siteName).ok && f.siteName.trim();
  const save = async () => {
    if (!ok) return;
    const s = await repo.createSite(f);
    onClose();
    location.hash = href('sites', s.id);
  };
  const field = (i: number, key: 'clientName' | 'siteName' | 'address', label: string, req = false) => (
    <div className="field">
      <label htmlFor={ids[i]}>{label}{req && ' *'}</label>
      <input id={ids[i]} value={f[key]} autoFocus={i === 0} maxLength={120} onChange={(e) => setF({ ...f, [key]: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && void save()} />
    </div>
  );
  return (
    <Sheet title="New site" onClose={onClose} footer={<Button variant="primary" disabled={!ok} onClick={() => void save()}>Create site</Button>}>
      {field(0, 'clientName', 'Client', true)}
      {field(1, 'siteName', 'Site name', true)}
      {field(2, 'address', 'Address')}
    </Sheet>
  );
}

function SiteRow({ site, panels }: { site: Site; panels: Panel[] }) {
  const c = counts(site, panels);
  const waiting = useWaitingCount(site.id);
  return (
    <a className="row-link" href={href('sites', site.id)}>
      <span className="grow">
        <b>{site.siteName}</b>
        <span className="cap">{site.clientName} · {c.zones} zones · {c.panels} panels · {c.items} items · {c.photos} photos</span>
      </span>
      {waiting > 0 && <StatusChip tone="warn">{waiting} waiting</StatusChip>}
      {c.notSet > 0 && <StatusChip tone="muted">{c.notSet} not set</StatusChip>}
      <span className="cap desk">{ago(lastUpdated(site, panels))}</span>
      <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
    </a>
  );
}

const sortSites = (sites: Site[], panels: Panel[]) => [...sites].sort((a, b) => lastUpdated(b, panels).localeCompare(lastUpdated(a, panels)));

export function Dashboard() {
  const v = useViewer();
  const sites = useSites();
  const panels = useAllPanels() ?? [];
  const waiting = useWaitingCount();
  const [creating, setCreating] = useState(false);
  const first = v?.name.split(' ')[0];
  if (!sites) return null;
  const all = sites.map((s) => counts(s, panels));
  const sum = (k: 'panels' | 'items' | 'photos') => all.reduce((n, c) => n + c[k], 0);
  return (
    <>
      <div className="head">
        <h1>{greeting()}{first ? `, ${first}` : ''}</h1>
        <Button variant="primary" icon={Plus} className="desk" onClick={() => setCreating(true)}>New site</Button>
      </div>
      {sites.length === 0 ? (
        <>
          <Card>
            <EmptyState icon={MapPin} title="Scope your first site" text="Create a site on your phone at the client, or import an existing site folder on a laptop.">
              <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New site</Button>
              <a className="btn desk" href={href('import')}><FolderInput size={18} strokeWidth={1.75} aria-hidden />Import folder</a>
            </EmptyState>
          </Card>
          <PhaseCard />
        </>
      ) : (
        <>
          <div className="stats">
            <Card><span className="cap">Sites</span><b className="stat">{sites.length}</b></Card>
            <Card><span className="cap">Panels</span><b className="stat">{sum('panels')}</b></Card>
            <Card><span className="cap">Items</span><b className="stat">{sum('items')}</b></Card>
            <Card><span className="cap">Photos</span><b className="stat">{sum('photos')}</b>{waiting > 0 && <span className="cap">{waiting} waiting to upload</span>}</Card>
          </div>
          <Card title="Recent sites" action={<a className="btn ghost" href={href('sites')}>All sites</a>}>
            <div className="list">{sortSites(sites, panels).slice(0, 5).map((s) => <SiteRow key={s.id} site={s} panels={panels} />)}</div>
          </Card>
          <Button variant="primary" size="lg" icon={Plus} className="fab phone" onClick={() => setCreating(true)}>New site</Button>
        </>
      )}
      {creating && <NewSiteSheet onClose={() => setCreating(false)} />}
    </>
  );
}

export function Sites() {
  const sites = useSites();
  const panels = useAllPanels() ?? [];
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  if (!sites) return null;
  const needle = q.trim().toLowerCase();
  const hit = (s: Site) => !needle || [s.siteName, s.clientName, s.address ?? '', ...panels.filter((p) => p.siteId === s.id).map((p) => p.name)]
    .some((t) => t.toLowerCase().includes(needle));
  const shown = sortSites(sites.filter(hit), panels);
  return (
    <>
      <div className="head"><h1>Sites</h1><Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>New site</Button></div>
      <div className="toolbar">
        <label className="search"><Search size={18} strokeWidth={1.75} aria-hidden /><input placeholder="Search sites and panels" aria-label="Search sites and panels" value={q} onChange={(e) => setQ(e.target.value)} /></label>
      </div>
      <Card>
        {sites.length === 0 ? <EmptyState icon={MapPin} title="No sites yet" text="Sites you create or import appear here, live on every device." />
          : shown.length === 0 ? <EmptyState icon={Search} title="No matches" text={`Nothing matches “${q}”.`} />
          : <div className="list">{shown.map((s) => <SiteRow key={s.id} site={s} panels={panels} />)}</div>}
      </Card>
      {creating && <NewSiteSheet onClose={() => setCreating(false)} />}
    </>
  );
}

// ---------- site ----------
function EditSiteSheet({ site, onClose }: { site: Site; onClose: () => void }) {
  const [del, setDel] = useState(false);
  const v = useViewer();
  const canDelete = !v || v.isOwner || v.canEdit; // PRD: Contributors can't delete a site
  if (del) return <Confirm title="Delete site?" text={`“${site.siteName}” and everything in it disappears from every device.`} action="Delete site" onClose={onClose}
    onConfirm={() => { void repo.deleteSite(site.id); location.hash = href('sites'); toast('Site deleted'); }} />;
  return (
    <Sheet title="Site details" onClose={onClose} footer={canDelete ? <Button variant="ghost" icon={Trash2} onClick={() => setDel(true)}>Delete site</Button> : undefined}>
      <TextField label="Client" value={site.clientName} required onCommit={(v) => void repo.updateSite(site.id, { clientName: v.trim() })} />
      <TextField label="Site name" value={site.siteName} required onCommit={(v) => void repo.updateSite(site.id, { siteName: v.trim() })} />
      <TextField label="Address" value={site.address ?? ''} onCommit={(v) => void repo.updateSite(site.id, { address: v.trim() || null })} />
    </Sheet>
  );
}

export function SiteScreen({ siteId, tab }: { siteId: string; tab: 'zones' | 'documents' | 'notes' }) {
  const site = useSite(siteId);
  const panels = usePanels(siteId) ?? [];
  const [sheet, setSheet] = useState<'zone' | 'edit' | null>(null);
  if (site === undefined) return null;
  if (!site || site.deletedAt) return <Card><EmptyState icon={MapPin} title="Site not found" text="It may have been deleted on another device." /></Card>;
  const zones = live(site.zones).sort((a, b) => a.order - b.order);
  const TABS = [['zones', 'Zones'], ['hierarchy', 'Hierarchy'], ['documents', 'Documents'], ['notes', 'Notes']] as const;
  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><a href={href('sites')}>Sites</a>›<span>{site.siteName}</span></nav>
      <div className="head">
        <div><h1>{site.siteName}</h1><p>{site.clientName}{site.address ? ` · ${site.address}` : ''} {site.status === 'exported' && <StatusChip tone="ok">Exported</StatusChip>}</p></div>
        <div className="acts">
          <Button onClick={() => setSheet('edit')}>Edit</Button>
          <a className="btn primary" href={href('sites', siteId, 'export')}><Download size={18} strokeWidth={1.75} aria-hidden />Export</a>
        </div>
      </div>
      <nav className="tabs" aria-label="Site sections">
        {TABS.map(([k, l]) => <a key={k} href={k === 'zones' ? href('sites', siteId) : href('sites', siteId, k)} aria-current={tab === k ? 'page' : undefined}>{l}</a>)}
      </nav>

      {tab === 'zones' && (
        <Card title={`Zones · ${zones.length}`} action={<Button icon={Plus} onClick={() => setSheet('zone')}>Add zone</Button>}>
          {zones.length === 0 ? <EmptyState icon={Layers} title="Add the first zone" text="A zone is an area of the site — Basement, Roof, Unit 2. Panels live inside zones." />
            : <div className="list">{zones.map((z) => {
              const ps = panels.filter((p) => p.zoneId === z.id);
              const photos = live(site.photos).filter((p) => p.ownerId === z.id).length;
              return (
                <a key={z.id} className="row-link" href={href('sites', siteId, 'zones', z.id)}>
                  <span className="grow"><b>{z.name}</b><span className="cap">{ps.length} panels · {ps.reduce((n, p) => n + live(p.items).length, 0)} items · {photos} zone photos</span></span>
                  <ChevronRight size={20} strokeWidth={1.75} aria-hidden />
                </a>
              );
            })}</div>}
        </Card>
      )}
      {tab === 'documents' && (
        <DocumentsTab site={site} />
      )}
      {tab === 'notes' && (
        <Card><TextField label="Site notes" multiline value={site.notes} placeholder="Access, contacts, hazards…" onCommit={(v) => void repo.updateSite(site.id, { notes: v })} /></Card>
      )}
      {sheet === 'zone' && <NameSheet title="Add zone" label="Zone name" onClose={() => setSheet(null)}
        onSave={(n) => void repo.addZone(siteId, n).then((z) => (location.hash = href('sites', siteId, 'zones', z.id)))} />}
      {sheet === 'edit' && <EditSiteSheet site={site} onClose={() => setSheet(null)} />}
    </>
  );
}
