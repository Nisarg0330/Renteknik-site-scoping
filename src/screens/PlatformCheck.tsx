import { useEffect, useRef, useState } from 'react';
import { deviceId, local } from '../data/local';
import { use, type Assets, type DB, type Downloads } from '../platform/claude';
import { Camera, Copy, Download, RefreshCw } from 'lucide-react';
import { Button, Card, StatusChip } from '../components/ui';
import { href } from '../app/router';

// Phase 0 spike runner (TRD S1–S6). Open on an iPhone, an Android phone and a
// laptop, run each card, then "Copy results" and paste them back.

type Status = 'pass' | 'warn' | 'fail' | 'wait';
type Result = { label: string; status: Status; detail: string };
type Peer = { id: string; label: string; at: number; seq: number; seenMs: number | null };

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;
const gb = (n: number) => `${(n / 1073741824).toFixed(2)} GB`;
const now = () => performance.now();
const deviceLabel = () => {
  const u = navigator.userAgent;
  const os = /iPhone|iPad/.test(u) ? 'iOS' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Other';
  const br = /Edg\//.test(u) ? 'Edge' : /CriOS|Chrome\//.test(u) ? 'Chrome' : /Firefox|FxiOS/.test(u) ? 'Firefox' : /Safari/.test(u) ? 'Safari' : 'Browser';
  return `${os} · ${br}`;
};
async function sha256(b: Blob) {
  const h = await crypto.subtle.digest('SHA-256', await b.arrayBuffer());
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function PlatformCheck() {
  const [res, setRes] = useState<Record<string, Result>>({});
  const put = (k: string, label: string, status: Status, detail: string) => setRes((r) => ({ ...r, [k]: { label, status, detail } }));
  const [db, setDb] = useState<DB | null>(null);
  const [assets, setAssets] = useState<Assets | null>(null);
  const [downloads, setDownloads] = useState<Downloads | null>(null);
  const [dev, setDev] = useState<string | null>(null);
  const [peers, setPeers] = useState<Peer[]>([]);
  const [shot, setShot] = useState<string | null>(null);
  const [copied, setCopied] = useState('');
  const seq = useRef(0);
  const lastPick = useRef<number | null>(null);
  const intervals = useRef<number[]>([]);
  const fileIn = useRef<HTMLInputElement>(null);

  // Capabilities, roles, device storage — runs once on load.
  useEffect(() => {
    void (async () => {
      put('sw', 'Service worker (offline app shell)', 'serviceWorker' in navigator ? 'warn' : 'fail',
        'serviceWorker' in navigator ? 'API present, but the sandboxed frame refuses registration' : 'Not available: the app cannot open with no signal');
      try {
        const { id, fresh } = await deviceId();
        setDev(id);
        const loads = ((await local.meta.get('loads'))?.value as number | undefined ?? 0) + 1;
        await local.meta.put({ key: 'loads', value: loads });
        put('idb', 'IndexedDB on this device', 'pass', `Works. Device ${id.slice(-6)}${fresh ? ' (new)' : ''}; page loads recorded here: ${loads}. Reload — this number must go up.`);
      } catch (e) {
        put('idb', 'IndexedDB on this device', 'fail', `Unavailable: ${String(e)}. Offline queue impossible in this view.`);
      }
      try {
        const persisted = (await navigator.storage?.persist?.()) ?? false;
        const est = await navigator.storage?.estimate?.();
        put('persist', 'Persistent storage + quota', persisted ? 'pass' : 'warn',
          `persist(): ${persisted}${est ? ` · used ${mb(est.usage ?? 0)} of ${gb(est.quota ?? 0)}` : ''}`);
      } catch (e) {
        put('persist', 'Persistent storage + quota', 'warn', String(e));
      }

      const [d, a, dl, u] = await Promise.all([use('db'), use('assets'), use('downloads'), use('user')]);
      setDb(d); setAssets(a); setDownloads(dl);
      put('db', 'Database (db)', d ? 'pass' : 'fail', d ? 'Available' : 'Unavailable — not on claude.ai, signed out, or not declared');
      put('assets', 'File storage (assets)', a ? 'pass' : 'fail', a ? 'Available — this viewer may upload' : 'Unavailable for this viewer (Contributors need upload:"interact")');
      put('downloads', 'Downloads', dl ? 'pass' : 'fail', dl ? 'Available' : 'Unavailable — export cannot save files');
      if (u) {
        const [id, owner, edit, write] = await Promise.all([u.id(), u.isOwner(), u.canEdit(), u.can('data.write')]);
        put('role', 'Role (S2)', 'pass', `id ${id ? id.slice(0, 8) + '…' : 'none'} · owner ${owner} · editor ${edit} · can write data ${write}`);
      } else put('role', 'Role (S2)', 'fail', 'user capability unavailable');

      if (a) {
        try {
          const { usage } = await a.list();
          put('quota', 'File storage quota (S3)', 'pass', `${usage.files}/${usage.maxFiles} files · ${gb(usage.bytes)} of ${gb(usage.maxBytes)}`);
        } catch (e) {
          put('quota', 'File storage quota (S3)', 'fail', JSON.stringify(e));
        }
      }
    })();
  }, []);

  // Live sync between devices (S1): every device writes diag/{deviceId}; all subscribe.
  useEffect(() => {
    if (!db || !dev) return;
    const off = db.collection('diag').onSnapshot(
      (s) => {
        const t = Date.now();
        setPeers((prev) =>
          s.docs.filter((d) => d.exists).map((d) => {
            const v = d.data() as { label: string; at: number; seq: number };
            const old = prev.find((p) => p.id === d.id);
            const fresh = (!old || old.seq !== v.seq) && t - v.at < 60000; // ignore stale pings from earlier visits
            return { id: d.id, label: v.label, at: v.at, seq: v.seq, seenMs: fresh && d.id !== dev ? t - v.at : old?.seenMs ?? null };
          }),
        );
      },
      (e) => put('live', 'Live updates (S1)', 'fail', `${e.code}: ${e.message}`),
    );
    return off;
  }, [db, dev]);

  async function roundTrip() {
    if (!db || !dev) return;
    try {
      const t0 = now();
      await db.doc(`diag/${dev}`).set({ label: deviceLabel(), at: Date.now(), seq: ++seq.current });
      const t1 = now();
      const back = await db.doc(`diag/${dev}`).get();
      const t2 = now();
      put('rt', 'Write + read round trip (S1)', back.exists ? 'pass' : 'fail', `write ${Math.round(t1 - t0)} ms · read ${Math.round(t2 - t1)} ms`);
      const q0 = now();
      const snap = await db.collection('diag').where('seq', '>=', 0).orderBy('at', 'desc').limit(50).get();
      put('query', 'Filtered + ordered query (S1)', 'pass', `${snap.size} docs in ${Math.round(now() - q0)} ms — per-site queries and cursor pulls are possible`);
    } catch (e) {
      put('rt', 'Write + read round trip (S1)', 'fail', JSON.stringify(e));
    }
  }

  // Camera + upload (S3, S5, B3). Each pick is timed against the previous one.
  async function onPhoto(f: File | undefined) {
    if (!f) return;
    const t = now();
    if (lastPick.current !== null) intervals.current.push((t - lastPick.current) / 1000);
    lastPick.current = t;
    const iv = intervals.current;
    put('cam', 'Camera via file input (S5)', 'pass',
      `${f.type || 'no type'} · ${mb(f.size)} · ${iv.length ? `shot-to-shot avg ${(iv.reduce((a, b) => a + b, 0) / iv.length).toFixed(1)} s over ${iv.length}` : 'take 5 in a row to time re-arm'}`);
    put('heic', 'Photo format reaching the app', f.type === 'image/heic' || f.type === 'image/heif' ? 'warn' : 'pass',
      f.type.includes('hei') ? 'HEIC — file storage rejects it; must convert to JPEG before upload' : `${f.type} — storable as-is`);
    setShot(URL.createObjectURL(f));
    if (!assets) return put('up', 'Upload + byte-exact check (S3, B3)', 'fail', 'No file storage in this view');
    try {
      const h0 = await sha256(f);
      const u0 = now();
      const up = await assets.upload(f, { type: f.type === 'image/jpg' ? 'image/jpeg' : f.type || 'image/jpeg' });
      const secs = (now() - u0) / 1000;
      const back = await (await fetch(up.url)).blob();
      const same = (await sha256(back)) === h0;
      put('up', 'Upload + byte-exact check (S3, B3)', same ? 'pass' : 'fail',
        `${mb(f.size)} in ${secs.toFixed(1)} s (${(f.size / 1048576 / secs).toFixed(1)} MB/s) · served bytes ${same ? 'identical' : 'DIFFER (platform re-encodes)'} · type ${up.contentType}`);
      await assets.delete(up.id);
    } catch (e) {
      put('up', 'Upload + byte-exact check (S3, B3)', 'fail', JSON.stringify(e));
    } finally {
      if (fileIn.current) fileIn.current.value = '';
    }
  }

  async function saveTest(bytes: number) {
    if (!downloads) return;
    const chunk = new Uint8Array(1048576).fill(65);
    const blob = new Blob(Array.from({ length: Math.ceil(bytes / chunk.length) }, () => chunk));
    const t0 = now();
    try {
      const r = await downloads.save({ filename: `renteknik-export-test-${mb(bytes).replace(' ', '')}.txt`, data: blob });
      put(`dl${bytes}`, `Save ${mb(bytes)} file (S6)`, 'pass', `${r.status} after ${((now() - t0) / 1000).toFixed(1)} s`);
    } catch (e) {
      put(`dl${bytes}`, `Save ${mb(bytes)} file (S6)`, 'fail', JSON.stringify(e));
    }
  }

  async function copy() {
    const text = JSON.stringify({ device: deviceLabel(), ua: navigator.userAgent, results: res, peers }, null, 1);
    try {
      await navigator.clipboard.writeText(text);
      setCopied('Copied — paste it into the chat.');
    } catch {
      setCopied('Clipboard refused; select the text below instead.');
    }
  }

  const TONE = { pass: 'ok', warn: 'warn', fail: 'danger', wait: 'muted' } as const;
  const WORD = { pass: 'Pass', warn: 'Check', fail: 'Fail', wait: '…' } as const;
  const rows = (keys: string[]) =>
    keys.filter((k) => res[k]).map((k) => (
      <div key={k}>
        <span>{res[k]!.label}</span>
        <StatusChip tone={TONE[res[k]!.status]}>{WORD[res[k]!.status]}</StatusChip>
        <span className="d">{res[k]!.detail}</span>
      </div>
    ));

  return (
    <>
      <nav className="crumbs" aria-label="Breadcrumb"><a href={href('settings')}>Settings</a>›<span>Platform check</span></nav>
      <div className="head">
        <div><h1>Platform check</h1><p>Gate G0: can claude.ai carry the app? Run on an iPhone, an Android phone and a laptop, then copy the results back.</p></div>
        <Button variant="primary" icon={Copy} onClick={copy}>Copy results</Button>
      </div>
      {copied && <p className="cap" role="status">{copied}</p>}
      {copied.startsWith('Clipboard') && <textarea className="dump" readOnly value={JSON.stringify({ device: deviceLabel(), results: res, peers })} />}

      <div className="grid">
        <Card title="Platform and role">
          <p className="cap">Database, file storage, downloads, and what your sharing level allows.</p>
          <div className="rows">{rows(['db', 'assets', 'downloads', 'role', 'quota'])}</div>
        </Card>

        <Card title="Sync between devices" action={<Button icon={RefreshCw} disabled={!db || !dev} onClick={roundTrip}>Ping</Button>}>
          <p className="cap">Open on two devices, tap Ping on one, watch it arrive on the other. Target under 5 s.</p>
          <div className="rows">
            {rows(['rt', 'query', 'live'])}
            {peers.map((p) => (
              <div key={p.id}>
                <span>{p.id === dev ? 'This device' : p.label} <span className="unit">· {p.id.slice(-6)}</span></span>
                <StatusChip tone={p.id === dev || p.seenMs === null ? 'muted' : p.seenMs < 5000 ? 'ok' : 'warn'}>
                  {p.id === dev ? 'me' : p.seenMs === null ? 'idle' : `${(p.seenMs / 1000).toFixed(1)} s`}
                </StatusChip>
                <span className="d">ping #{p.seq} · sent {new Date(p.at).toLocaleTimeString()} (assumes both clocks agree)</span>
              </div>
            ))}
          </div>
        </Card>

        <Card title="Offline storage">
          <p className="cap">Photos taken in a basement must survive until signal returns.</p>
          <div className="rows">{rows(['idb', 'persist', 'sw'])}</div>
        </Card>

        <Card title="Camera and upload" action={<Button icon={Camera} onClick={() => fileIn.current?.click()}>Take photo</Button>}>
          <p className="cap">Take 5 photos in a row, fast, like walking down a panel. Each is uploaded, read back, compared byte for byte, then deleted.</p>
          <input ref={fileIn} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPhoto(e.target.files?.[0])} />
          <div className="rows">{rows(['cam', 'heic', 'up'])}</div>
          {shot && <img className="thumb" src={shot} alt="Last test photo" />}
        </Card>

        <Card title="Saving export files">
          <p className="cap">Large exports must save without crashing, especially Safari on a Mac.</p>
          <div className="rows">{rows(['dl10485760', 'dl1073741824'])}</div>
          <div className="acts">
            <Button icon={Download} disabled={!downloads} onClick={() => saveTest(10485760)}>Save 10 MB</Button>
            <Button icon={Download} disabled={!downloads} onClick={() => saveTest(1073741824)}>Save 1 GB</Button>
          </div>
        </Card>
      </div>
    </>
  );
}
