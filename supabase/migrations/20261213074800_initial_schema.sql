-- MATH LOK ∞ Initial Schema, RLS Policies, Triggers, and Storage Configuration
create schema if not exists internal;
revoke all on schema internal from public, anon, authenticated;

-- Helper: updated_at trigger (SECURITY INVOKER, pinned search_path)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. Profiles (1:1 with auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Mathematician',
  bio text not null default '',
  avatar_path text,
  theme text not null default 'dark' check (theme in ('dark', 'light')),
  accent_color text not null default '#2979FF',
  font_size text not null default 'medium' check (font_size in ('small', 'medium', 'large')),
  storage_quota_bytes bigint not null default 1073741824,
  last_backup_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- 2. Folders (for Files & Notes)
create table if not exists public.folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scope text not null check (scope in ('files', 'notes')),
  name text not null,
  parent_id uuid references public.folders(id) on delete cascade,
  color text not null default '#35D5F2',
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_folders_user_scope on public.folders(user_id, scope) where deleted_at is null;
create index if not exists idx_folders_parent on public.folders(parent_id);

create trigger trg_folders_updated_at
  before update on public.folders
  for each row execute function public.set_updated_at();

-- 3. Stories
create table if not exists public.stories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text not null default '',
  content_html text not null default '',
  content_text text not null default '',
  category text not null default 'Fiction' check (
    category in ('Horror', 'Mystery', 'Thriller', 'Romance', 'Comedy', 'Motivational', 'Historical', 'Fiction', 'Personal', 'Other')
  ),
  status text not null default 'draft' check (status in ('draft', 'published')),
  cover_path text,
  tags text[] not null default '{}',
  word_count integer not null default 0,
  reading_time_min integer not null default 1,
  is_favourite boolean not null default false,
  last_opened_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_stories_user_active on public.stories(user_id, updated_at desc) where deleted_at is null;
create index if not exists idx_stories_user_trash on public.stories(user_id, deleted_at desc) where deleted_at is not null;
create index if not exists idx_stories_tags on public.stories using gin(tags);

create trigger trg_stories_updated_at
  before update on public.stories
  for each row execute function public.set_updated_at();

-- 4. Files
create table if not exists public.files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  name text not null,
  original_name text not null,
  storage_path text not null,
  mime_type text not null,
  extension text not null,
  size_bytes bigint not null default 0 check (size_bytes >= 0),
  description text not null default '',
  tags text[] not null default '{}',
  is_favourite boolean not null default false,
  last_opened_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_files_user_active on public.files(user_id, created_at desc) where deleted_at is null;
create index if not exists idx_files_folder on public.files(folder_id);
create index if not exists idx_files_user_trash on public.files(user_id, deleted_at desc) where deleted_at is not null;
create index if not exists idx_files_tags on public.files using gin(tags);

create trigger trg_files_updated_at
  before update on public.files
  for each row execute function public.set_updated_at();

-- 5. Notes
create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.folders(id) on delete set null,
  title text not null,
  content_markdown text not null default '',
  template text not null default 'General Notes' check (
    template in (
      'General Notes',
      'Mathematics Notes',
      'Lecture Notes',
      'Personal Ideas',
      'YouTube Video Ideas',
      'Research Notes',
      'Important Information'
    )
  ),
  tags text[] not null default '{}',
  is_pinned boolean not null default false,
  is_archived boolean not null default false,
  is_favourite boolean not null default false,
  last_opened_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notes_user_active on public.notes(user_id, is_pinned desc, updated_at desc) where deleted_at is null;
create index if not exists idx_notes_folder on public.notes(folder_id);
create index if not exists idx_notes_user_trash on public.notes(user_id, deleted_at desc) where deleted_at is not null;
create index if not exists idx_notes_tags on public.notes using gin(tags);

create trigger trg_notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-- 6. Mathematics Library Entries
create table if not exists public.math_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null check (
    subject in (
      'Algebra',
      'Real Analysis',
      'Calculus',
      'Linear Algebra',
      'Differential Equations',
      'Coordinate Geometry',
      'Trigonometry',
      'Number Theory',
      'Set Theory',
      'Probability',
      'Statistics',
      'Abstract Algebra',
      'Topology',
      'Mathematical Logic'
    )
  ),
  entry_type text not null check (
    entry_type in (
      'Theorem',
      'Definition',
      'Proof',
      'Mathematical Problem',
      'Solution',
      'Important Concept'
    )
  ),
  title text not null,
  statement_latex text not null default '',
  proof_or_notes text not null default '',
  tags text[] not null default '{}',
  is_favourite boolean not null default false,
  last_opened_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_math_entries_user_subject on public.math_entries(user_id, subject, updated_at desc) where deleted_at is null;
create index if not exists idx_math_entries_tags on public.math_entries using gin(tags);

create trigger trg_math_entries_updated_at
  before update on public.math_entries
  for each row execute function public.set_updated_at();

-- 7. Formula Collection
create table if not exists public.formulas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  latex text not null,
  explanation text not null default '',
  subject text not null default 'Calculus',
  variables jsonb not null default '[]'::jsonb,
  tags text[] not null default '{}',
  is_favourite boolean not null default false,
  last_opened_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_formulas_user_subject on public.formulas(user_id, subject, updated_at desc) where deleted_at is null;
create index if not exists idx_formulas_tags on public.formulas using gin(tags);

create trigger trg_formulas_updated_at
  before update on public.formulas
  for each row execute function public.set_updated_at();

-- 8. Mathematical Workspace Sessions
create table if not exists public.workspace_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'Untitled Workspace',
  equation_latex text not null default '',
  plots jsonb not null default '[]'::jsonb,
  drawing_data jsonb not null default '{"strokes":[]}'::jsonb,
  whiteboard_data jsonb not null default '{"strokes":[]}'::jsonb,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_workspace_user on public.workspace_sessions(user_id, updated_at desc) where deleted_at is null;

create trigger trg_workspace_sessions_updated_at
  before update on public.workspace_sessions
  for each row execute function public.set_updated_at();

-- 9. Version History (Stories & Notes)
create table if not exists public.item_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_type text not null check (item_type in ('story', 'note')),
  item_id uuid not null,
  version_number integer not null default 1,
  title text not null,
  content text not null,
  snapshot jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_item_versions_lookup on public.item_versions(user_id, item_type, item_id, created_at desc);

-- 10. Knowledge Links (Knowledge Graph edges)
create table if not exists public.knowledge_links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('story', 'note', 'file', 'formula', 'math_entry')),
  source_id uuid not null,
  target_type text not null check (target_type in ('story', 'note', 'file', 'formula', 'math_entry')),
  target_id uuid not null,
  relation_label text not null default 'connected',
  created_at timestamptz not null default now(),
  unique (user_id, source_type, source_id, target_type, target_id)
);

create index if not exists idx_knowledge_links_user on public.knowledge_links(user_id);

-- 11. Activity Logs (Universal Timeline & Recently Viewed)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('created', 'updated', 'viewed', 'uploaded', 'deleted', 'restored', 'exported', 'backed_up')),
  entity_type text not null check (entity_type in ('story', 'file', 'note', 'formula', 'math_entry', 'workspace', 'system')),
  entity_id uuid,
  entity_title text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_user_time on public.activity_logs(user_id, created_at desc);

-- 12. Verified Cloud Backups
create table if not exists public.backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text not null,
  size_bytes bigint not null default 0,
  item_counts jsonb not null default '{}'::jsonb,
  checksum text not null,
  verified boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_backups_user_time on public.backups(user_id, created_at desc);

-- Enable RLS on ALL tables
alter table public.profiles enable row level security;
alter table public.folders enable row level security;
alter table public.stories enable row level security;
alter table public.files enable row level security;
alter table public.notes enable row level security;
alter table public.math_entries enable row level security;
alter table public.formulas enable row level security;
alter table public.workspace_sessions enable row level security;
alter table public.item_versions enable row level security;
alter table public.knowledge_links enable row level security;
alter table public.activity_logs enable row level security;
alter table public.backups enable row level security;

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

create policy "profiles_select_own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
create policy "profiles_update_own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'folders', 'stories', 'files', 'notes', 'math_entries',
    'formulas', 'workspace_sessions', 'item_versions',
    'knowledge_links', 'activity_logs', 'backups'
  ]
  loop
    execute format(
      'create policy "%I_select_own" on public.%I for select to authenticated using ((select auth.uid()) = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "%I_insert_own" on public.%I for insert to authenticated with check ((select auth.uid()) = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "%I_update_own" on public.%I for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);',
      tbl, tbl
    );
    execute format(
      'create policy "%I_delete_own" on public.%I for delete to authenticated using ((select auth.uid()) = user_id);',
      tbl, tbl
    );
  end loop;
end $$;

create or replace function internal.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Mathematician'
    )
  )
  on conflict (id) do nothing;

  insert into public.formulas (user_id, name, latex, explanation, subject, tags, is_favourite)
  values
    (
      new.id,
      'Euler''s Identity',
      'e^{i\pi} + 1 = 0',
      'Unites the five fundamental constants of mathematics: e, i, pi, 1, and 0.',
      'Algebra',
      array['sample', 'complex-analysis', 'fundamental'],
      true
    ),
    (
      new.id,
      'Quadratic Formula',
      'x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}',
      'Closed-form roots for any quadratic equation ax^2 + bx + c = 0 where a != 0.',
      'Algebra',
      array['sample', 'polynomials'],
      false
    ),
    (
      new.id,
      'Gaussian Integral',
      '\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}',
      'Improper integral foundational to probability theory and normal distributions.',
      'Calculus',
      array['sample', 'integration', 'probability'],
      true
    ),
    (
      new.id,
      'Golden Ratio',
      '\varphi = \frac{1 + \sqrt{5}}{2} \approx 1.6180339887',
      'Positive solution to phi^2 = phi + 1, appearing across Fibonacci spirals and geometry.',
      'Number Theory',
      array['sample', 'fibonacci', 'geometry'],
      true
    ),
    (
      new.id,
      'Bayes'' Theorem',
      'P(A \mid B) = \frac{P(B \mid A)\,P(A)}{P(B)}',
      'Updates conditional probability of hypothesis A given observed evidence B.',
      'Probability',
      array['sample', 'inference', 'statistics'],
      false
    ),
    (
      new.id,
      'Taylor Series Expansion',
      'f(x) = \sum_{n=0}^{\infty} \frac{f^{(n)}(a)}{n!}(x - a)^n',
      'Represents an infinitely differentiable function locally as an infinite power series.',
      'Real Analysis',
      array['sample', 'series', 'calculus'],
      false
    );

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function internal.handle_new_user();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  (
    'vault-files',
    'vault-files',
    false,
    52428800,
    array[
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain',
      'text/csv',
      'text/markdown',
      'application/csv',
      'image/jpeg',
      'image/png',
      'image/webp',
      'application/zip',
      'application/x-zip-compressed',
      'application/json',
      'application/octet-stream'
    ]
  ),
  (
    'story-covers',
    'story-covers',
    false,
    10485760,
    array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
  )
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "storage_select_own" on storage.objects
  for select to authenticated
  using (
    bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage_update_own" on storage.objects
  for update to authenticated
  using (
    bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "storage_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id in ('vault-files', 'story-covers')
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
