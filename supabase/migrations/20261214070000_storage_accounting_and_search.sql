-- MATH LOK ∞ Upgrade 1 & 2: Accurate Storage Accounting & Global Search History

alter table public.profiles
  add column if not exists storage_provider text not null default 'supabase',
  add column if not exists storage_plan text not null default 'free' check (storage_plan in ('free', 'pro')),
  add column if not exists target_quota_bytes bigint not null default 107374182400;

create table if not exists public.search_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  query text not null,
  scope text not null default 'all' check (scope in ('all', 'story', 'file', 'note', 'formula', 'math_entry', 'folder')),
  created_at timestamptz not null default now()
);

create index if not exists idx_search_history_user_time
  on public.search_history(user_id, created_at desc);

alter table public.search_history enable row level security;
revoke all on table public.search_history from anon;
grant select, insert, delete on table public.search_history to authenticated;

create policy "search_history_select_own" on public.search_history
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "search_history_insert_own" on public.search_history
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "search_history_delete_own" on public.search_history
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Accurate Storage Accounting RPC (SECURITY INVOKER, pinned search_path)
create or replace function public.get_storage_summary()
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_provider text := 'supabase';
  v_plan text := 'free';
  v_quota bigint := 1073741824;
  v_target bigint := 107374182400;
  v_active_files bigint := 0;
  v_trashed_files bigint := 0;
  v_backups bigint := 0;
  v_covers bigint := 0;
  v_vault_objects bigint := 0;
  v_used bigint := 0;
  v_max_file bigint := 52428800;
begin
  if v_uid is null then
    return jsonb_build_object('error', 'unauthenticated');
  end if;

  select
    coalesce(p.storage_provider, 'supabase'),
    coalesce(p.storage_plan, 'free'),
    coalesce(p.storage_quota_bytes, 1073741824),
    coalesce(p.target_quota_bytes, 107374182400)
  into v_provider, v_plan, v_quota, v_target
  from public.profiles p
  where p.id = v_uid;

  if v_plan = 'pro' then
    v_max_file := 5368709120;
  else
    v_max_file := 52428800;
  end if;

  select
    coalesce(sum(size_bytes) filter (where deleted_at is null), 0),
    coalesce(sum(size_bytes) filter (where deleted_at is not null), 0)
  into v_active_files, v_trashed_files
  from public.files
  where user_id = v_uid;

  select coalesce(sum(size_bytes), 0)
  into v_backups
  from public.backups
  where user_id = v_uid;

  select
    coalesce(sum((o.metadata->>'size')::bigint) filter (where o.bucket_id = 'story-covers'), 0),
    coalesce(sum((o.metadata->>'size')::bigint) filter (where o.bucket_id = 'vault-files'), 0)
  into v_covers, v_vault_objects
  from storage.objects o
  where o.bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(o.name))[1] = v_uid::text;

  v_used := greatest(v_vault_objects + v_covers, v_active_files + v_trashed_files + v_backups + v_covers);

  return jsonb_build_object(
    'provider', v_provider,
    'plan', v_plan,
    'quota_bytes', v_quota,
    'target_quota_bytes', v_target,
    'max_file_bytes', v_max_file,
    'used_bytes', v_used,
    'remaining_bytes', greatest(0, v_quota - v_used),
    'active_files_bytes', v_active_files,
    'trashed_files_bytes', v_trashed_files,
    'backups_bytes', v_backups,
    'covers_bytes', v_covers
  );
end;
$$;

revoke all on function public.get_storage_summary() from public, anon;
grant execute on function public.get_storage_summary() to authenticated;
