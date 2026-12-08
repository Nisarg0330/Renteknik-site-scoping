import { useEffect, useId, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import type { PanelType } from '@renteknik/domain';
import type { Check } from '@renteknik/domain';
import { Button } from './ui';

/** Text that saves on blur / Enter — one write per edit, not per keystroke. */
export function TextField({ label, value, onCommit, placeholder, multiline, required }: {
  label: string; value: string; onCommit: (v: string) => void; placeholder?: string; multiline?: boolean; required?: boolean;
}) {
  const id = useId();
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  const commit = () => { if (v !== value && (!required || v.trim())) onCommit(v); else if (required && !v.trim()) setV(value); };
  const common = { id, value: v, placeholder, onChange: (e: { target: { value: string } }) => setV(e.target.value), onBlur: commit };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {multiline ? <textarea rows={4} {...common} /> : <input {...common} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />}
    </div>
  );
}

/** Number with unit suffix and preset chips; validates with a domain check. */
export function NumberField({ label, value, unit, presets = [], check, onCommit }: {
  label: string; value: number | null; unit: string; presets?: readonly number[]; check: (v: number | null) => Check; onCommit: (v: number | null) => void;
}) {
  const id = useId();
  const [v, setV] = useState(value?.toString() ?? '');
  useEffect(() => setV(value?.toString() ?? ''), [value]);
  const parsed = v.trim() === '' ? null : Number(v);
  const c = Number.isNaN(parsed) ? ({ ok: false, error: 'Numbers only' } as const) : check(parsed);
  const commit = (n: number | null) => { if (n !== value && check(n).ok) onCommit(n); };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className={`num ${c.ok ? '' : 'bad'}`}>
        <input id={id} inputMode="numeric" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => c.ok && commit(parsed)}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-invalid={!c.ok} />
        <span className="unit">{unit}</span>
      </div>
      {!c.ok && <span className="hint bad">{c.error}</span>}
      {c.ok && c.warn && <span className="hint">{c.warn}</span>}
      {!!presets.length && (
        <div className="presets">
          {presets.map((p) => (
            <button key={p} type="button" className="chip" aria-pressed={value === p} onClick={() => { setV(String(p)); commit(p); }}>{p} {unit}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export const TYPE_LABEL: Record<PanelType, string> = { main: 'Main', submain: 'Sub-main', panel: 'Panel', unset: 'Not set' };

export const PanelTypeTag = ({ type }: { type: PanelType }) => <span className={`ptag ${type}`}><i aria-hidden />{TYPE_LABEL[type]}</span>;

export function SegmentedControl({ value, onChange }: { value: PanelType; onChange: (v: PanelType) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label="Panel type">
      {(['main', 'submain', 'panel', 'unset'] as const).map((t) => (
        <button key={t} type="button" role="radio" aria-checked={value === t} className={t} onClick={() => onChange(t)}>
          <i aria-hidden />{TYPE_LABEL[t]}
        </button>
      ))}
    </div>
  );
}

export function Select({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    </div>
  );
}

/** Bottom sheet on phone, right drawer on desktop. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-h"><h2>{title}</h2><button className="iconbtn" aria-label="Close" onClick={onClose}><X size={20} strokeWidth={1.75} /></button></div>
        <div className="sheet-b">{children}</div>
        {footer && <div className="sheet-f">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ title, text, action, onConfirm, onClose }: { title: string; text: string; action: string; onConfirm: () => void; onClose: () => void }) {
  return (
    <Sheet title={title} onClose={onClose} footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="danger" onClick={() => { onConfirm(); onClose(); }}>{action}</Button></>}>
      <p>{text}</p>
    </Sheet>
  );
}

/** One-field sheet for "Add zone / panel". */
export function NameSheet({ title, label, onSave, onClose }: { title: string; label: string; onSave: (name: string) => void; onClose: () => void }) {
  const [v, setV] = useState('');
  const id = useId();
  const save = () => { if (v.trim()) { onSave(v.trim()); onClose(); } };
  return (
    <Sheet title={title} onClose={onClose} footer={<Button variant="primary" disabled={!v.trim()} onClick={save}>Add</Button>}>
      <div className="field">
        <label htmlFor={id}>{label}</label>
        <input id={id} autoFocus value={v} maxLength={80} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </div>
    </Sheet>
  );
}
