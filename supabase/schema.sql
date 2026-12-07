-- Renteknik Site Scoping: Supabase schema. Paste into Supabase › SQL Editor › Run (safe to re-run).
--
-- Same document model as the claude.ai build: one JSON document per site and per panel,
-- addressed by path ('sites/{id}', 'sites/{id}/panels/{id}'). Nested maps deep-merge on update,
-- which the app's offline sync relies on. Access follows the PRD permission table.

-- ---------- documents ----------
create table if not exists public.docs (
  path        text primary key,
  collection  text not null,           -- 'sites' or 'sites/{id}/panels'
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);
create index if not exists docs_collection on public.docs (collection);
alter table public.docs replica identity full;

-- ---------- team ----------
create table if not exists public.roles (
  uid   uuid primary key references auth.users (id) on delete cascade,
  role  text not null check (role in ('owner', 'editor', 'contributor')),
  name  text not null default ''
);

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.roles where uid = auth.uid()
$$;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.roles where uid = auth.uid())
$$;

-- ---------- deep merge (matches the app's domain/merge.ts) ----------
create or replace function public.jsonb_deep_merge(a jsonb, b jsonb) returns jsonb
language plpgsql immutable as $$
declare k text; out jsonb;
begin
  if jsonb_typeof(a) is distinct from 'object' or jsonb_typeof(b) is distinct from 'object' then return b; end if;
  out := a;
  for k in select jsonb_object_keys(b) loop
    out := jsonb_set(out, array[k], case when out ? k then public.jsonb_deep_merge(out -> k, b -> k) else b -> k end);
  end loop;
  return out;
end $$;

create or replace function public.collection_of(p text) returns text
language sql immutable as $$ select regexp_replace(p, '/[^/]+$', '') $$;

-- set: replace the whole document. update: deep-merge into it (creates it if missing).
-- security invoker, so the row-level security below applies to every write.
create or replace function public.doc_set(p_path text, p_data jsonb) returns void
language sql security invoker set search_path = public as $$
  insert into public.docs (path, collection, data) values (p_path, public.collection_of(p_path), p_data)
  on conflict (path) do update set data = excluded.data, updated_at = now()
$$;
create or replace function public.doc_update(p_path text, p_data jsonb) returns void
language sql security invoker set search_path = public as $$
  insert into public.docs (path, collection, data) values (p_path, public.collection_of(p_path), p_data)
  on conflict (path) do update set data = public.jsonb_deep_merge(public.docs.data, excluded.data), updated_at = now()
$$;

-- Deleting a site needs Editor+, restoring one needs Owner (records are soft-deleted, never removed).
create or replace function public.guard_site_delete() returns trigger
language plpgsql security definer set search_path = public as $$
declare was boolean; now_del boolean;
begin
  if new.collection <> 'sites' then return new; end if;
  was := coalesce(old.data ->> 'deletedAt', '') <> '';
  now_del := coalesce(new.data ->> 'deletedAt', '') <> '';
  if now_del and not was and public.my_role() not in ('owner', 'editor') then
    raise exception 'Only editors can delete a site' using errcode = '42501';
  end if;
  if was and not now_del and public.my_role() <> 'owner' then
    raise exception 'Only the owner can restore a site' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists guard_site_delete on public.docs;
create trigger guard_site_delete before update on public.docs for each row execute function public.guard_site_delete();

-- ---------- row-level security ----------
alter table public.docs enable row level security;
alter table public.roles enable row level security;

drop policy if exists docs_read on public.docs;
drop policy if exists docs_insert on public.docs;
drop policy if exists docs_update on public.docs;
create policy docs_read on public.docs for select to authenticated using (public.is_member());
create policy docs_insert on public.docs for insert to authenticated with check (public.is_member() and collection = public.collection_of(path));
create policy docs_update on public.docs for update to authenticated using (public.is_member()) with check (public.is_member());
-- no delete policy: nothing is ever hard-deleted from the app

drop policy if exists roles_read on public.roles;
drop policy if exists roles_owner_write on public.roles;
create policy roles_read on public.roles for select to authenticated using (uid = auth.uid() or public.is_member());
create policy roles_owner_write on public.roles for all to authenticated using (public.my_role() = 'owner') with check (public.my_role() = 'owner');

-- ---------- live updates ----------
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- ---------- photo and document storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assets', 'assets', false, 20971520,
        array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf', 'application/json', 'text/csv', 'text/plain'])
on conflict (id) do update set file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists assets_read on storage.objects;
drop policy if exists assets_upload on storage.objects;
create policy assets_read on storage.objects for select to authenticated
  using (bucket_id = 'assets' and public.is_member());
create policy assets_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'assets' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
