import { useRef, useState, type DragEvent } from 'react';
import { AlertTriangle, CheckCircle2, ChevronRight, FolderInput, FolderOpen, Laptop, RotateCcw } from 'lucide-react';
import { Button, Card, EmptyState, StatusChip, toast } from '../components/ui';
import { useSites } from '../data/hooks';
import { attach, commitImport, relPath, useImportProgress } from '../data/importer';
import { planImport, type ImportPlan, type SkipReason, type WarnCode } from '../domain/importPlan';
import { href } from '../app/router';
import { useOnline } from '../app/viewer';

type Rel = File & { relPath?: string };
const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(2)} GB` : `${(b / 1024 ** 2).toFixed(1)} MB`);
const WARN: Record<WarnCode, string> = {
  too_deep: 'Folders deeper than item level are merged into the item',
  duplicate_site: 'A site with this name exists — this import becomes a separate copy',
  multiple_folders: 'Several folders were dropped — only the first is imported',
};
const SKIP: Record<SkipReason, string> = { system: 'System file', unsupported: "Can't be stored here (Excel, Word, DWG…) — keep it in SharePoint", too_large: 'Over 20 MB' };

// E1: drag uses webkitGetAsEntry + readEntries (batched by 100, so loop until empty).
async function walk(entry: FileSystemEntry, prefix: string, out: Rel[]) {
  if (entry.isFile) {
    const f = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push(Object.assign(f, { relPath: prefix + f.name }));
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await walk(e, `${prefix}${entry.name}/`, out);
    }
  }
}

function FolderPicker({ onFiles, label, primary }: { onFiles: (f: Rel[]) => void; label: string; primary?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" hidden multiple {...{ webkitdirectory: '' }}
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) onFiles(f); }} />
      <Button variant={primary ? 'primary' : 'secondary'} icon={FolderOpen} onClick={() => input.current?.click()}>{label}</Button>
    </>
  );
}

function Dropzone({ onFiles }: { onFiles: (f: Rel[]) => void }) {
  const [over, setOver] = useState(false);
  const [reading, setReading] = useState(false);
  const drop = async (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const entries = [...e.dataTransfer.items].map((i) => i.webkitGetAsEntry()).filter((x): x is FileSystemEntry => !!x);
    if (!entries.some((x) => x.isDirectory)) { toast('Drop a site folder, not loose files'); return; }
    setReading(true);
    const out: Rel[] = [];
    for (const en of entries) await walk(en, '', out);
    setReading(false);
    onFiles(out);
  };
  return (
    <div className={`dropzone ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => void drop(e)}>
      <FolderInput aria-hidden />
      <h2>{reading ? 'Reading folder…' : 'Drop a site folder here'}</h2>
      <p className="cap">From the master folder: Site › Zones › Panels › Items. The folder is only read, never changed.</p>
      <FolderPicker onFiles={onFiles} label="Choose folder" />
    </div>
  );
}

function Preview({ plan, onCancel, onImported }: { plan: ImportPlan<File>; onCancel: () => void; onImported: (siteId: string) => void }) {
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const t = plan.totals;
  const go = async () => { setBusy(true); try { onImported((await commitImport(plan)).id); } catch (e) { toast((e as Error).message); setBusy(false); } };
  return (
    <div className="split">
      <Card title={plan.siteName}>
        <div className="ptree">
          {plan.zones.map((z) => (
            <details key={z.name} open={plan.zones.length < 6}>
              <summary><b>{z.name}</b> <span className="cap">{z.panels.length} panels · {z.photos.length} zone photos</span></summary>
              {z.panels.map((p) => (
                <details key={p.name}>
                  <summary>{p.name} <span className="cap">{p.items.length} items · {p.photos.length + p.items.reduce((n, i) => n + i.photos.length, 0)} photos</span></summary>
                  <ul>{p.items.map((i) => <li key={i.name}>{i.name} <span className="cap">{i.photos.length} photos</span></li>)}</ul>
                </details>
              ))}
            </details>
          ))}
          {plan.documents.length > 0 && <details><summary><b>Documents</b> <span className="cap">{plan.documents.length}</span></summary><ul>{plan.documents.map((d) => <li key={d.path.join('/')}>{d.path.at(-1)}</li>)}</ul></details>}
        </div>
      </Card>
      <div>
        <div className="stats">
          {([['Zones', t.zones], ['Panels', t.panels], ['Items', t.items], ['Photos', t.photos], ['Documents', t.documents], ['Size', mb(t.bytes)]] as const).map(([k, v]) => (
            <Card key={k}><span className="cap">{k}</span><b className="stat">{v}</b></Card>
          ))}
        </div>
        {(plan.warnings.length > 0 || plan.skipped.length > 0) && (
          <Card title="Check before importing">
            <div className="rows">
              {plan.warnings.map((w, i) => <div key={i}><span><AlertTriangle size={16} className="tx-warn" aria-hidden /> {WARN[w.code]}</span><span className="d">{w.path}</span></div>)}
              {plan.skipped.length > 0 && (
                <details>
                  <summary>{plan.skipped.length} files skipped</summary>
                  <div className="rows">{plan.skipped.map((s) => <div key={s.path}><span className="d">{s.path}</span><span className="cap">{SKIP[s.reason]}</span></div>)}</div>
                </details>
              )}
            </div>
          </Card>
        )}
        <div className="acts">
          <Button variant="primary" size="lg" disabled={busy || !online || t.photos + t.documents === 0} onClick={() => void go()}>{busy ? 'Importing…' : 'Import site'}</Button>
          <Button variant="ghost" onClick={onCancel}>Choose another folder</Button>
          {!online && <StatusChip tone="muted">Connect to import</StatusChip>}
        </div>
      </div>
    </div>
  );
}

/** Sites whose imported files are still uploading, or waiting for the folder after a reload (E8). */
function InProgress({ only }: { only?: string }) {
  const sites = useSites() ?? [];
  const { bySite, attached } = useImportProgress();
  const rows = sites.filter((s) => { const p = bySite.get(s.id); return p && p.done < p.total && (!only || s.id === only); });
  if (!rows.length) return null;
  const resume = async (f: Rel[]) => toast(`${await attach(f)} files matched — uploading`);
  return (
    <>
      {rows.map((s) => {
        const p = bySite.get(s.id)!;
        const stuck = p.pending > 0 && attached === 0;
        return (
          <Card key={s.id} title={`Importing ${s.siteName}`} action={<a className="btn ghost" href={href('sites', s.id)}>Open site<ChevronRight size={18} aria-hidden /></a>}>
            <progress className="bar" max={p.total} value={p.done} />
            <p className="cap">{p.done.toLocaleString()} of {p.total.toLocaleString()} files uploaded{p.failed ? ` · ${p.failed} failed (see Sync)` : ''}</p>
            {stuck ? (
              <div className="acts"><span className="cap"><RotateCcw size={14} aria-hidden /> The page was reloaded. Re-select the same folder to resume.</span><FolderPicker primary onFiles={(f) => void resume(f)} label="Re-select folder" /></div>
            ) : <p className="cap">Keep this tab open until Synced. The site is already visible on every device; photos fill in as they upload.</p>}
          </Card>
        );
      })}
    </>
  );
}

export function Import() {
  const sites = useSites() ?? [];
  const [plan, setPlan] = useState<ImportPlan<File> | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const take = (files: Rel[]) => {
    const refs = files.map((f) => ({ path: relPath(f).split('/'), size: f.size, file: f as File }));
    if (refs.every((r) => r.path.length < 2)) { toast('Choose the site folder itself'); return; }
    setPlan(planImport(refs, sites.map((s) => s.siteName)));
  };
  return (
    <>
      <div className="head"><h1>Import a site folder</h1></div>
      <div className="phone"><Card tone="sunken"><EmptyState icon={Laptop} title="Import runs on a laptop" text="Imported sites appear here automatically." /></Card></div>
      <div className="desk">
        {done ? (
          <>
            <Card><EmptyState icon={CheckCircle2} title="Site imported" text="Records are saved. Photos and documents now upload in the background — keep this tab open until Synced.">
              <a className="btn primary" href={href('sites', done)}>Open site</a>
              <Button onClick={() => { setDone(null); setPlan(null); }}>Import another</Button>
            </EmptyState></Card>
            <InProgress only={done} />
          </>
        ) : plan ? <Preview plan={plan} onCancel={() => setPlan(null)} onImported={(id) => { setDone(id); setPlan(null); }} />
          : <><Dropzone onFiles={take} /><InProgress /></>}
      </div>
    </>
  );
}
