import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Download, FileSpreadsheet, FileText, FolderArchive, GitFork, ListTree, Printer, Table2, Trash2, Upload } from 'lucide-react';
import { Button, Card, EmptyState, StatusChip, toast } from '../components/ui';
import { Confirm, PanelTypeTag, SegmentedControl } from '../components/fields';
import { usePanels, useSite } from '../data/hooks';
import { kick } from '../data/sync';
import * as repo from '../data/repo';
import { buildHierarchy, type HierRow } from '../domain/hierarchy';
import { ISSUE_LABEL } from '../domain/exportPlan';
import { amps, voltage } from '../domain/validate';
import { itemLabel, live, type Panel, type Site, type SiteDocument } from '../domain/types';
import { assetBlob, assetUrl, use } from '../platform';
import { href } from '../app/router';
import { useOnline, useViewer } from '../app/viewer';
import { preflight, runExport, type Progress } from '../export/run';

const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.max(0.1, b / 1024 ** 2).toFixed(1)} MB`);

function Crumbs({ site, here }: { site: Site; here: string }) {
  return <nav className="crumbs" aria-label="Breadcrumb"><a href={href('sites')}>Sites</a>›<a href={href('sites', site.id)}>{site.siteName}</a>›<span>{here}</span></nav>;
}

function useSiteData(siteId: string) {
  const site = useSite(siteId);
  const panels = usePanels(siteId);
  if (site === undefined || panels === undefined) return { loading: true as const };
  if (!site || site.deletedAt) return { loading: false as const, site: null, panels: [] };
  const zoneIds = new Set(live(site.zones).map((z) => z.id));
  return { loading: false as const, site, panels: panels.filter((p) => zoneIds.has(p.zoneId)) };
}
const Gone = () => <Card><EmptyState icon={GitFork} title="Site not found" text="It may have been deleted on another device." /></Card>;

// ---------- Hierarchy (D1–D6) ----------
function InlineNumber({ value, unit, label, check, onCommit }: { value: number | null; unit: string; label: string; check: typeof amps; onCommit: (v: number | null) => void }) {
  const [v, setV] = useState(value?.toString() ?? '');
  useEffect(() => setV(value?.toString() ?? ''), [value]);
  const n = v.trim() === '' ? null : Number(v);
  const bad = Number.isNaN(n) || !check(n).ok;
  return (
    <span className={`num inline ${bad ? 'bad' : ''}`}>
      <input inputMode="numeric" aria-label={label} value={v} onChange={(e) => setV(e.target.value)} aria-invalid={bad}
        onBlur={() => !bad && n !== value && onCommit(n)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      <span className="unit">{unit}</span>
    </span>
  );
}

function Gauge({ panels }: { panels: Panel[] }) {
  const n = (t: Panel['panelType']) => panels.filter((p) => p.panelType === t).length;
  const set = panels.length - n('unset');
  const pct = panels.length ? Math.round((set / panels.length) * 100) : 0;
  return (
    <Card title="Hierarchy completion" action={<b className="stat">{pct}%</b>}>
      <div className="gauge" role="img" aria-label={`${set} of ${panels.length} panels have a type`}>
        {(['main', 'submain', 'panel', 'unset'] as const).map((t) => n(t) > 0 && <i key={t} className={t} style={{ flexGrow: n(t) }} />)}
      </div>
      <div className="acts">{(['main', 'submain', 'panel', 'unset'] as const).map((t) => <span key={t} className="cap"><PanelTypeTag type={t} /> {n(t)}</span>)}</div>
    </Card>
  );
}

function Issues({ rows, siteId }: { rows: HierRow[]; siteId: string }) {
  const panelIssues = rows.filter((r) => !r.item && r.issues.length);
  const noBreaker = rows.filter((r) => r.item && r.issues.length);
  if (!panelIssues.length && !noBreaker.length) return <Card tone="sunken"><p className="cap"><CheckCircle2 size={16} aria-hidden /> No issues: every panel has a type, rating and voltage.</p></Card>;
  return (
    <Card title={`Issues · ${panelIssues.length + (noBreaker.length ? 1 : 0)}`}>
      <div className="list">
        {panelIssues.map((r) => (
          <a key={r.panel.id} className="row-link" href={href('sites', siteId, 'panels', r.panel.id)}>
            <AlertTriangle size={18} className={r.issues.some((i) => i === 'orphan' || i === 'exceeds_parent') ? 'tx-danger' : 'tx-warn'} aria-hidden />
            <span className="grow"><b>{r.panel.name}</b><span className="cap">{r.issues.map((i) => ISSUE_LABEL[i]).join(' · ')}</span></span>
            <ChevronRight size={20} aria-hidden />
          </a>
        ))}
        {noBreaker.length > 0 && <div className="row-link"><AlertTriangle size={18} className="tx-warn" aria-hidden /><span className="grow"><b>{noBreaker.length} items</b><span className="cap">No breaker size</span></span></div>}
      </div>
    </Card>
  );
}

function Editor({ site, panels }: { site: Site; panels: Panel[] }) {
  const sorted = [...panels].sort((a, b) => (site.zones[a.zoneId]?.order ?? 0) - (site.zones[b.zoneId]?.order ?? 0) || a.order - b.order);
  const save = (p: Panel, patch: Parameters<typeof repo.updatePanel>[1]) => repo.updatePanel(p, patch).catch((e: Error) => toast(e.message));
  return (
    <div className="htable" role="table" aria-label="Panels">
      <div className="hrow hhead desk" role="row"><span>Panel</span><span>Type</span><span>Fed from</span><span>Rating</span><span>Voltage</span></div>
      {sorted.map((p) => (
        <div key={p.id} className="hrow" role="row">
          <span><a href={href('sites', site.id, 'panels', p.id)}><b>{p.name}</b></a><span className="cap"> {site.zones[p.zoneId]?.name}</span></span>
          <SegmentedControl value={p.panelType} onChange={(t) => void save(p, { panelType: t })} />
          <select aria-label={`${p.name} fed from`} value={p.fedFrom ?? ''} onChange={(e) => void save(p, { fedFrom: e.target.value || null })}>
            <option value="">Not set</option>
            <option value="utility">Utility</option>
            {sorted.filter((x) => x.id !== p.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
          <InlineNumber label={`${p.name} rating`} unit="A" value={p.ratingA} check={amps} onCommit={(v) => void save(p, { ratingA: v })} />
          <InlineNumber label={`${p.name} voltage`} unit="V" value={p.voltageV} check={voltage} onCommit={(v) => void save(p, { voltageV: v })} />
        </div>
      ))}
    </div>
  );
}

function Tree({ rows, siteId }: { rows: HierRow[]; siteId: string }) {
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const toggle = (id: string) => setClosed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const shown: HierRow[] = [];
  let hideBelow: number | null = null;
  for (const r of rows) {
    if (hideBelow !== null && r.depth > hideBelow) continue;
    hideBelow = null;
    shown.push(r);
    if (!r.item && closed.has(r.panel.id)) hideBelow = r.depth;
  }
  return (
    <div className="tree" role="tree">
      <div className="trow root" style={{ '--d': 0 } as React.CSSProperties}><b>Utility</b></div>
      {shown.map((r) => r.item ? (
        <a key={r.item.id} role="treeitem" className="trow leaf" style={{ '--d': r.depth + 1 } as React.CSSProperties} href={href('sites', siteId, 'items', r.item.id)}>
          <span className="grow">{itemLabel(r.item)}</span>
          <span className={r.item.breakerA ? '' : 'tx-warn'}>{r.item.breakerA ? `${r.item.breakerA} A` : '— A'}</span>
        </a>
      ) : (
        <div key={r.panel.id} role="treeitem" aria-expanded={!closed.has(r.panel.id)} className={`trow ${r.panel.panelType} ${r.issues.length ? 'issue' : ''}`} style={{ '--d': r.depth + 1 } as React.CSSProperties}>
          <button type="button" className="twist" aria-label={closed.has(r.panel.id) ? 'Expand' : 'Collapse'} onClick={() => toggle(r.panel.id)}>
            {closed.has(r.panel.id) ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
          </button>
          <i aria-hidden />
          <a className="grow" href={href('sites', siteId, 'panels', r.panel.id)}><b>{r.panel.name}</b> <span className="cap">{r.zoneName}</span></a>
          <span className="cap">{r.panel.ratingA ?? '—'} A · {r.panel.voltageV ?? '—'} V</span>
        </div>
      ))}
    </div>
  );
}

export function HierarchyScreen({ siteId }: { siteId: string }) {
  const d = useSiteData(siteId);
  const [view, setView] = useState<'editor' | 'tree'>('editor');
  if (d.loading) return null;
  if (!d.site) return <Gone />;
  const { site, panels } = d;
  const rows = buildHierarchy(panels, site.zones);
  return (
    <>
      <Crumbs site={site} here="Hierarchy" />
      <div className="head">
        <h1>Hierarchy</h1>
        <div className="acts">
          <div className="seg two" role="radiogroup" aria-label="View">
            <button type="button" role="radio" aria-checked={view === 'editor'} onClick={() => setView('editor')}><Table2 size={16} aria-hidden />Editor</button>
            <button type="button" role="radio" aria-checked={view === 'tree'} onClick={() => setView('tree')}><ListTree size={16} aria-hidden />Tree</button>
          </div>
          {view === 'tree' && <Button icon={Printer} className="desk" onClick={() => print()}>Print</Button>}
        </div>
      </div>
      {panels.length === 0 ? <Card><EmptyState icon={GitFork} title="No panels yet" text="Add zones and panels first; they all appear here to wire up." /></Card> : (
        <div className="split side-first">
          <div className="no-print"><Gauge panels={panels} /><Issues rows={rows} siteId={siteId} /></div>
          <div>{view === 'editor' ? <Card><Editor site={site} panels={panels} /></Card> : <Card title={site.siteName}><Tree rows={rows} siteId={siteId} /></Card>}</div>
        </div>
      )}
    </>
  );
}

// ---------- Export (F1–F6) ----------
export function ExportScreen({ siteId }: { siteId: string }) {
  const d = useSiteData(siteId);
  const viewer = useViewer();
  const online = useOnline();
  const [mode, setMode] = useState<'zip' | 'xlsx'>('zip');
  const [pf, setPf] = useState<Awaited<ReturnType<typeof preflight>> | null>(null);
  const [state, setState] = useState<{ kind: 'idle' } | { kind: 'running'; p: Progress } | { kind: 'done'; files: string[] } | { kind: 'error'; msg: string }>({ kind: 'idle' });
  const [anyway, setAnyway] = useState(false);
  const key = d.loading || !d.site ? '' : d.site.updatedAt + d.panels.map((p) => p.updatedAt).join();
  useEffect(() => { if (!d.loading && d.site) void preflight(d.site, d.panels).then(setPf); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (d.loading) return null;
  if (!d.site) return <Gone />;
  const { site, panels } = d;
  const waiting = pf?.waiting.length ?? 0;
  const blocked = mode === 'zip' && waiting > 0 && !anyway;
  const go = async () => {
    setState({ kind: 'running', p: { step: 'Starting', done: 0, total: 1 } });
    try {
      const files = await runExport(site, panels, mode === 'zip', viewer?.name || 'Unknown', (p) => setState({ kind: 'running', p }));
      setState({ kind: 'done', files });
    } catch (e) { setState({ kind: 'error', msg: (e as Error).message ?? String(e) }); }
  };
  const check = (okay: boolean, label: string) => (
    <div><span>{okay ? <CheckCircle2 size={18} className="tx-ok" aria-hidden /> : <AlertTriangle size={18} className="tx-warn" aria-hidden />} {label}</span></div>
  );

  return (
    <>
      <Crumbs site={site} here="Export" />
      <div className="head"><div><h1>Export</h1><p>{site.lastExportedAt ? `Last exported ${new Date(site.lastExportedAt).toLocaleString()}` : 'Not exported yet'}</p></div></div>
      {state.kind === 'done' ? (
        <Card>
          <EmptyState icon={CheckCircle2} title="Export saved" text={`${state.files.join(', ')} — save it to the client's SharePoint folder. The site is marked Exported.`}>
            <a className="btn" href={href('sites', siteId)}>Back to site</a>
            <Button onClick={() => setState({ kind: 'idle' })}>Export again</Button>
          </EmptyState>
        </Card>
      ) : state.kind === 'running' ? (
        <Card title="Exporting…">
          <p className="cap">{state.p.step}{state.p.total > 1 ? ` · ${state.p.done} / ${state.p.total}` : ''}</p>
          <progress className="bar" max={state.p.total} value={state.p.done} />
          <p className="cap">Keep this tab open. Each file asks you to confirm the download.</p>
        </Card>
      ) : (
        <>
          <div className="options" role="radiogroup" aria-label="Export type">
            <button type="button" role="radio" aria-checked={mode === 'zip'} className="card option" onClick={() => setMode('zip')}>
              <FolderArchive aria-hidden /><b>Excel + photos (.zip)</b>
              <span className="cap">{pf ? `${pf.plan.photos.length} photos · about ${mb(pf.bytes)}${pf.bytes > 1024 ** 3 ? ' · split into 1 GB parts' : ''}` : '…'}</span>
            </button>
            <button type="button" role="radio" aria-checked={mode === 'xlsx'} className="card option" onClick={() => setMode('xlsx')}>
              <FileSpreadsheet aria-hidden /><b>Excel only</b><span className="cap">Scope and Hierarchy sheets with photo file names</span>
            </button>
          </div>
          <Card title="Before you export">
            <div className="rows">
              {check(waiting === 0, waiting ? `${waiting} photos still on another device (not uploaded)` : pf?.localOnly ? `All photos available · ${pf.localOnly} only on this device so far` : 'All photos uploaded')}
              {check(!pf?.notSet, pf?.notSet ? `${pf.notSet} panels with type Not set` : 'Every panel has a type')}
              {check(!pf?.noBreaker, pf?.noBreaker ? `${pf.noBreaker} items without a breaker size` : 'Every item has a breaker size')}
            </div>
            {mode === 'zip' && waiting > 0 && !anyway && (
              <div className="acts">
                <Button variant="primary" onClick={() => { kick(0); location.hash = href('sync'); }}>Wait for sync</Button>
                <Button onClick={() => setAnyway(true)}>Export anyway</Button>
              </div>
            )}
            {anyway && waiting > 0 && <p className="cap">The workbook gets a “Missing photos” sheet listing them.</p>}
          </Card>
          {state.kind === 'error' && <Card tone="sunken"><p className="tx-danger">Export failed: {state.msg}</p></Card>}
          <div className="acts">
            <Button variant="primary" size="lg" icon={Download} disabled={!pf || blocked || (!online && mode === 'zip')} onClick={() => void go()}>Export</Button>
            {!online && mode === 'zip' && <StatusChip tone="muted">Connect to export photos</StatusChip>}
          </div>
        </>
      )}
    </>
  );
}

// ---------- Documents (G1) ----------
export function DocumentsTab({ site }: { site: Site }) {
  const input = useRef<HTMLInputElement>(null);
  const online = useOnline();
  const [busy, setBusy] = useState(0);
  const [del, setDel] = useState<SiteDocument | null>(null);
  const docs = live(site.docs).sort((a, b) => a.filename.localeCompare(b.filename));
  const upload = async (files: File[]) => {
    setBusy(files.length);
    for (const f of files) {
      try { await repo.addDocument(site.id, f); } catch (e) { toast((e as Error).message); }
      setBusy((n) => n - 1);
    }
  };
  const download = async (d: SiteDocument) => {
    const blob = await assetBlob(d.assetId!);
    const dl = await use('downloads');
    if (dl) await dl.save({ filename: d.filename, data: blob });
    else window.open(URL.createObjectURL(blob));
  };
  return (
    <Card title={`Documents · ${docs.length}`} action={
      <>
        <input ref={input} type="file" hidden multiple accept={Object.keys(repo.DOC_TYPES).map((e) => `.${e}`).join(',')}
          onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void upload(f); }} />
        <Button icon={Upload} disabled={!online || busy > 0} onClick={() => input.current?.click()}>{busy ? `Uploading ${busy}…` : 'Upload'}</Button>
      </>
    }>
      {docs.length === 0 ? <EmptyState icon={FileText} title="No documents yet" text="Upload drawings, single-line diagrams and quotes as PDF or images. Excel and Word files can't be stored here — keep those in SharePoint." />
        : <div className="list">{docs.map((d) => (
          <div key={d.id} className="row-link">
            <FileText size={20} aria-hidden />
            <a className="grow" href="#" onClick={(e) => { e.preventDefault(); if (d.assetId) void assetUrl(d.assetId).then((u) => window.open(u, '_blank', 'noopener')); }}><b>{d.filename}</b><span className="cap">{mb(d.bytes)} · {d.sourcePath ? 'Imported' : 'Uploaded'}</span></a>
            <button type="button" className="iconbtn" aria-label={`Download ${d.filename}`} onClick={() => void download(d)}><Download size={20} /></button>
            <button type="button" className="iconbtn" aria-label={`Delete ${d.filename}`} onClick={() => setDel(d)}><Trash2 size={20} /></button>
          </div>
        ))}</div>}
      {del && <Confirm title="Delete document?" text={`${del.filename} disappears from every device.`} action="Delete" onClose={() => setDel(null)} onConfirm={() => void repo.deleteDocument(site.id, del.id)} />}
    </Card>
  );
}
