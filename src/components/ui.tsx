import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  size?: 'md' | 'lg';
  icon?: LucideIcon;
};
export function Button({ variant = 'secondary', size = 'md', icon: Icon, className = '', children, ...rest }: BtnProps) {
  return (
    <button className={`btn ${variant} ${size === 'lg' ? 'lg' : ''} ${className}`} {...rest}>
      {Icon && <Icon size={18} strokeWidth={1.75} aria-hidden />}
      {children}
    </button>
  );
}

export function IconButton({ icon: Icon, label, badge, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon; label: string; badge?: number }) {
  return (
    <button className="iconbtn" aria-label={label} title={label} {...rest}>
      <Icon size={20} strokeWidth={1.75} aria-hidden />
      {!!badge && <span className="badge">{badge}</span>}
    </button>
  );
}

export function Card({ title, action, tone, children }: { title?: ReactNode; action?: ReactNode; tone?: 'accent' | 'sunken'; children?: ReactNode }) {
  return (
    <section className={`card ${tone ?? ''}`}>
      {(title || action) && <div className="card-h">{title && <h2>{title}</h2>}{action}</div>}
      {children}
    </section>
  );
}

export type Tone = 'ok' | 'warn' | 'danger' | 'muted';
export const StatusChip = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`chip ${tone}`}>{children}</span>;

export function EmptyState({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon strokeWidth={1.5} aria-hidden />
      <h2>{title}</h2>
      <p>{text}</p>
      {children && <div className="acts">{children}</div>}
    </div>
  );
}

// Toast: call toast('…') anywhere; <Toaster/> is mounted once in the shell.
let push: ((m: string) => void) | null = null;
export const toast = (m: string) => push?.(m);
export function Toaster() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    push = (m) => { setMsg(m); clearTimeout(t); t = setTimeout(() => setMsg(null), 4000); };
    return () => { push = null; clearTimeout(t); };
  }, []);
  return msg ? <div className="toast" role="status">{msg}</div> : null;
}
