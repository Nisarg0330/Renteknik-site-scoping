import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, ImageOff, Plus, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useBlob } from '../data/hooks';
import { assetUrl } from '../platform';
import type { Photo } from '@renteknik/domain';

const urlCache = new Map<string, Promise<string>>();
/** Resolves an uploaded asset id to a URL (async: Supabase signs its download links). */
export function useAssetUrl(id: string | null): string | null {
  const [u, setU] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setU(null); return; }
    let live = true;
    if (!urlCache.has(id)) urlCache.set(id, assetUrl(id).catch((e) => { urlCache.delete(id); throw e; }));
    urlCache.get(id)!.then((x) => live && setU(x), () => live && setU(null));
    return () => { live = false; };
  }, [id]);
  return u;
}

/** Best available source: bytes on this device first, then the uploaded asset. */
export function usePhotoSrc(p: Photo, kind: 'preview' | 'original'): string | null {
  const row = useBlob(p.id);
  const blob = kind === 'preview' ? row?.preview ?? null : row?.original ?? row?.preview ?? null;
  const url = useMemo(() => (blob ? URL.createObjectURL(blob as Blob) : null), [blob]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  const id = kind === 'preview' ? p.previewAssetId ?? p.assetId : p.assetId ?? p.previewAssetId;
  const remote = useAssetUrl(url ? null : id);
  return url ?? remote;
}

/** 'waiting' | 'uploading' | 'failed' | null (synced or remote). */
export function useUploadState(p: Photo) {
  const row = useBlob(p.id);
  if (!row || row.state === 'synced') return null;
  return row.state === 'local' || row.state === 'pending' ? 'waiting' : row.state;
}

export function PhotoTile({ photo, onOpen, size }: { photo: Photo; onOpen?: () => void; size?: 'sm' }) {
  const src = usePhotoSrc(photo, 'preview');
  const st = useUploadState(photo);
  const [broken, setBroken] = useState(false);
  return (
    <button type="button" className={`tile ${size ?? ''}`} onClick={onOpen} aria-label={`Photo${st ? `, ${st}` : ''}`}>
      {src && !broken ? <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} /> : <ImageOff aria-hidden />}
      {st && <span className={`st ${st}`} title={st}>{st === 'failed' ? <AlertCircle size={12} aria-hidden /> : null}</span>}
    </button>
  );
}

/** Horizontal strip of tiles with an optional add button that opens camera or gallery. */
export function PhotoStrip({ photos, onAdd, onOpen }: { photos: Photo[]; onAdd?: (files: File[]) => void; onOpen: (i: number) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="strip">
      {onAdd && (
        <>
          <input ref={input} type="file" accept="image/*" multiple hidden
            onChange={(e) => { const f = [...(e.target.files ?? [])].slice(0, 20); e.target.value = ''; if (f.length) onAdd(f); }} />
          <button type="button" className="tile add" onClick={() => input.current?.click()} aria-label="Add photos"><Plus aria-hidden /></button>
        </>
      )}
      {photos.map((p, i) => <PhotoTile key={p.id} photo={p} onOpen={() => onOpen(i)} />)}
    </div>
  );
}

function Slide({ photo, zoom }: { photo: Photo; zoom: boolean }) {
  const src = usePhotoSrc(photo, 'original');
  return <div className={`slide ${zoom ? 'zoom' : ''}`}>{src ? <img src={src} alt="" /> : <ImageOff aria-hidden />}</div>;
}

/** B5: full-screen original, swipe between photos, zoom toggle (pinch zoom inside the claude.ai frame is unreliable). */
export function PhotoViewer({ photos, start, onClose }: { photos: Photo[]; start: number; onClose: () => void }) {
  const track = useRef<HTMLDivElement>(null);
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState(false);
  const go = (n: number) => { const t = track.current; if (t) t.scrollTo({ left: n * t.clientWidth }); };
  useEffect(() => { const t = track.current; if (t) t.scrollLeft = start * t.clientWidth; }, [start]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') go(i + 1); if (e.key === 'ArrowLeft') go(i - 1); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  });
  return (
    <div className="viewer" role="dialog" aria-modal aria-label="Photo viewer">
      <div className="viewer-bar">
        <span className="label">{i + 1} / {photos.length}</span>
        <button className="iconbtn" aria-label={zoom ? 'Fit' : 'Zoom'} onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut /> : <ZoomIn />}</button>
        <button className="iconbtn" aria-label="Close" onClick={onClose}><X /></button>
      </div>
      <div className="viewer-track" ref={track} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((p) => <Slide key={p.id} photo={p} zoom={zoom} />)}
      </div>
      {i > 0 && <button className="iconbtn nav prev" aria-label="Previous photo" onClick={() => go(i - 1)}><ChevronLeft /></button>}
      {i < photos.length - 1 && <button className="iconbtn nav next" aria-label="Next photo" onClick={() => go(i + 1)}><ChevronRight /></button>}
    </div>
  );
}
