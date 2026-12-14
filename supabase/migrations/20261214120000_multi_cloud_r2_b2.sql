-- MATH LOK ∞ Multi-Cloud Storage Migration (Cloudflare R2 + Backblaze B2 + Supabase)

alter table public.files
  add column if not exists storage_provider text not null default 'supabase' check (storage_provider in ('r2', 'b2', 'supabase')),
  add column if not exists storage_bucket text not null default 'vault-files',
  add column if not exists object_etag text;

create index if not exists idx_files_user_provider
  on public.files(user_id, storage_provider);

alter table public.stories
  add column if not exists cover_provider text not null default 'supabase' check (cover_provider in ('r2', 'b2', 'supabase'));

alter table public.backups
  add column if not exists storage_provider text not null default 'supabase' check (storage_provider in ('r2', 'b2', 'supabase')),
  add column if not exists storage_bucket text not null default 'vault-files';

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
  v_max_file bigint := 52428800;

  -- Files per provider
  v_r2_active bigint := 0;
  v_r2_trashed bigint := 0;
  v_r2_count integer := 0;
  v_b2_active bigint := 0;
  v_b2_trashed bigint := 0;
  v_b2_count integer := 0;
  v_sb_active bigint := 0;
  v_sb_trashed bigint := 0;
  v_sb_count integer := 0;

  -- Backups per provider
  v_r2_backups bigint := 0;
  v_b2_backups bigint := 0;
  v_sb_backups bigint := 0;

  -- Supabase storage objects & file counts
  v_covers bigint := 0;
  v_sb_vault_objects bigint := 0;
  v_active_count integer := 0;
  v_trashed_count integer := 0;

  -- File type breakdown
  v_doc_bytes bigint := 0;
  v_doc_count integer := 0;
  v_sheet_bytes bigint := 0;
  v_sheet_count integer := 0;
  v_img_bytes bigint := 0;
  v_img_count integer := 0;
  v_arch_bytes bigint := 0;
  v_arch_count integer := 0;
  v_other_bytes bigint := 0;
  v_other_count integer := 0;

  v_supabase_used bigint := 0;
  v_total_used bigint := 0;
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
    coalesce(sum(size_bytes) filter (where storage_provider = 'r2' and deleted_at is null), 0),
    coalesce(sum(size_bytes) filter (where storage_provider = 'r2' and deleted_at is not null), 0),
    count(*) filter (where storage_provider = 'r2')::integer,

    coalesce(sum(size_bytes) filter (where storage_provider = 'b2' and deleted_at is null), 0),
    coalesce(sum(size_bytes) filter (where storage_provider = 'b2' and deleted_at is not null), 0),
    count(*) filter (where storage_provider = 'b2')::integer,

    coalesce(sum(size_bytes) filter (where storage_provider = 'supabase' and deleted_at is null), 0),
    coalesce(sum(size_bytes) filter (where storage_provider = 'supabase' and deleted_at is not null), 0),
    count(*) filter (where storage_provider = 'supabase')::integer,

    count(*) filter (where deleted_at is null)::integer,
    count(*) filter (where deleted_at is not null)::integer,

    coalesce(sum(size_bytes) filter (where lower(extension) in ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt')), 0),
    count(*) filter (where lower(extension) in ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt'))::integer,

    coalesce(sum(size_bytes) filter (where lower(extension) in ('xls', 'xlsx', 'csv')), 0),
    count(*) filter (where lower(extension) in ('xls', 'xlsx', 'csv'))::integer,

    coalesce(sum(size_bytes) filter (where lower(extension) in ('jpg', 'jpeg', 'png', 'webp')), 0),
    count(*) filter (where lower(extension) in ('jpg', 'jpeg', 'png', 'webp'))::integer,

    coalesce(sum(size_bytes) filter (where lower(extension) = 'zip'), 0),
    count(*) filter (where lower(extension) = 'zip')::integer,

    coalesce(sum(size_bytes) filter (where lower(extension) not in ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'zip')), 0),
    count(*) filter (where lower(extension) not in ('pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt', 'xls', 'xlsx', 'csv', 'jpg', 'jpeg', 'png', 'webp', 'zip'))::integer
  into
    v_r2_active, v_r2_trashed, v_r2_count,
    v_b2_active, v_b2_trashed, v_b2_count,
    v_sb_active, v_sb_trashed, v_sb_count,
    v_active_count, v_trashed_count,
    v_doc_bytes, v_doc_count,
    v_sheet_bytes, v_sheet_count,
    v_img_bytes, v_img_count,
    v_arch_bytes, v_arch_count,
    v_other_bytes, v_other_count
  from public.files
  where user_id = v_uid;

  select
    coalesce(sum(size_bytes) filter (where storage_provider = 'r2'), 0),
    coalesce(sum(size_bytes) filter (where storage_provider = 'b2'), 0),
    coalesce(sum(size_bytes) filter (where storage_provider = 'supabase'), 0)
  into v_r2_backups, v_b2_backups, v_sb_backups
  from public.backups
  where user_id = v_uid;

  select
    coalesce(sum((o.metadata->>'size')::bigint) filter (where o.bucket_id = 'story-covers'), 0),
    coalesce(sum((o.metadata->>'size')::bigint) filter (where o.bucket_id = 'vault-files'), 0)
  into v_covers, v_sb_vault_objects
  from storage.objects o
  where o.bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(o.name))[1] = v_uid::text;

  v_supabase_used := greatest(v_sb_vault_objects + v_covers, v_sb_active + v_sb_trashed + v_sb_backups + v_covers);
  v_total_used := v_r2_active + v_r2_trashed + v_r2_backups + v_b2_active + v_b2_trashed + v_b2_backups + v_supabase_used;

  return jsonb_build_object(
    'provider', v_provider,
    'plan', v_plan,
    'quota_bytes', v_quota,
    'target_quota_bytes', v_target,
    'max_file_bytes', v_max_file,
    'used_bytes', v_total_used,
    'remaining_bytes', greatest(0, v_quota - v_supabase_used),
    'active_files_bytes', v_r2_active + v_b2_active + v_sb_active,
    'trashed_files_bytes', v_r2_trashed + v_b2_trashed + v_sb_trashed,
    'backups_bytes', v_r2_backups + v_b2_backups + v_sb_backups,
    'covers_bytes', v_covers,
    'total_file_count', v_active_count + v_trashed_count,
    'active_file_count', v_active_count,
    'trashed_file_count', v_trashed_count,
    'r2_used_bytes', v_r2_active + v_r2_trashed + v_r2_backups,
    'r2_file_count', v_r2_count,
    'b2_used_bytes', v_b2_active + v_b2_trashed + v_b2_backups,
    'b2_file_count', v_b2_count,
    'supabase_used_bytes', v_supabase_used,
    'supabase_file_count', v_sb_count,
    'by_category', jsonb_build_object(
      'documents', jsonb_build_object('bytes', v_doc_bytes, 'count', v_doc_count),
      'spreadsheets', jsonb_build_object('bytes', v_sheet_bytes, 'count', v_sheet_count),
      'images', jsonb_build_object('bytes', v_img_bytes, 'count', v_img_count),
      'archives', jsonb_build_object('bytes', v_arch_bytes, 'count', v_arch_count),
      'other', jsonb_build_object('bytes', v_other_bytes, 'count', v_other_count)
    )
  );
end;
$$;

revoke all on function public.get_storage_summary() from public, anon;
grant execute on function public.get_storage_summary() to authenticated;
