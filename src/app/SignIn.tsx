import { useEffect, useId, useState, type ReactNode } from 'react';
import { LogIn } from 'lucide-react';
import { Button, Card } from '../components/ui';
import { auth, BACKEND, use } from '../platform';
import { Logo } from './Shell';

type Gate = 'loading' | 'out' | 'not_member' | 'in';

/** Supabase build only: nothing renders until a signed-in member is known. claude.ai signs people in itself. */
export function AuthGate({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<Gate>(BACKEND === 'claude' ? 'in' : 'loading');
  useEffect(() => {
    if (BACKEND === 'claude') return;
    let off = () => {};
    void auth().then((a) => {
      off = a!.onChange(async (signedIn) => {
        if (!signedIn) return setGate('out');
        const u = await use('user');
        setGate((await u?.can('member')) ? 'in' : 'not_member');
      });
    });
    return () => off();
  }, []);
  if (gate === 'in') return <>{children}</>;
  if (gate === 'loading') return null;
  return <div className="signin"><div className="signin-box"><div className="ident"><Logo /><b>Site Scoping</b></div>{gate === 'out' ? <SignInForm /> : <NotMember />}</div></div>;
}

function SignInForm() {
  const ids = [useId(), useId()];
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); setMsg(null);
    try { await (await auth())!.signIn(email.trim(), pw); }
    catch (e) { setMsg((e as { code?: string }).code === 'invalid_credential' ? 'Wrong email or password.' : (e as Error).message); setBusy(false); }
  };
  const reset = async () => {
    if (!email.trim()) return setMsg('Type your email first.');
    try { await (await auth())!.resetPassword(email.trim()); setMsg('Password reset email sent.'); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <Card title="Sign in">
      <form onSubmit={(e) => { e.preventDefault(); void go(); }}>
        <div className="field"><label htmlFor={ids[0]}>Work email</label><input id={ids[0]} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="field"><label htmlFor={ids[1]}>Password</label><input id={ids[1]} type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required /></div>
        {msg && <p className="cap" role="alert">{msg}</p>}
        <div className="acts">
          <Button variant="primary" icon={LogIn} type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
          <Button variant="ghost" type="button" onClick={() => void reset()}>Forgot password</Button>
        </div>
      </form>
    </Card>
  );
}

function NotMember() {
  return (
    <Card title="Almost there">
      <p className="cap">You're signed in, but the owner hasn't added you to the team yet. Ask them to add you, then reload.</p>
      <div className="acts"><Button onClick={() => void auth().then((a) => a?.signOut())}>Sign out</Button></div>
    </Card>
  );
}
