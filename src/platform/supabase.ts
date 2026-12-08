// Supabase build of the web app: the shared backend (packages/data/src/supabase.ts) plus the
// browser parts: env config, downloads, sign-in that reloads the page.
import { createClient } from '@supabase/supabase-js';
import { supabaseBackend } from '@renteknik/data/supabase';
import type { Downloads, Platform, User } from './types';

const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY);
const be = supabaseBackend(sb);
const ready = sb.auth.getSession().then(({ data }) => data.session);

const downloads: Downloads = {
  async save({ filename, data }) {
    const blob = typeof data === 'string' ? new Blob([data]) : data;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    return { status: 'saved' };
  },
};

const user: User = {
  me: async () => {
    const s = await ready;
    const r = await be.role();
    return { id: s?.user.id ?? null, name: r?.name || s?.user.email?.split('@')[0] || '', avatarUrl: '', isOwner: r?.role === 'owner', canEdit: r?.role === 'owner' || r?.role === 'editor' };
  },
  id: be.uid,
  isOwner: async () => (await be.role())?.role === 'owner',
  canEdit: async () => ['owner', 'editor'].includes((await be.role())?.role ?? ''),
  can: async (name) => (name === 'member' ? (await be.role()) !== null : null),
};

export const platform: Platform = {
  name: 'supabase',
  use: async (name) => ((await ready) ? ({ db: be.db, assets: be.assets, downloads, user } as never)[name] : null),
  assetUrl: be.assetUrl,
  assetBlob: be.assetBlob,
  auth: {
    onChange: (cb) => {
      void ready.then((s) => cb(!!s));
      const { data } = sb.auth.onAuthStateChange((e, s) => { if (e === 'SIGNED_OUT' || e === 'SIGNED_IN') cb(!!s); });
      return () => data.subscription.unsubscribe();
    },
    signIn: async (email, password) => {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw { code: error.code === 'invalid_credentials' ? 'invalid_credential' : error.code, message: error.message };
      location.reload(); // re-runs startSync with a session
    },
    resetPassword: async (email) => { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname }); if (error) throw error; },
    signOut: async () => { await sb.auth.signOut(); location.reload(); },
  },
};
