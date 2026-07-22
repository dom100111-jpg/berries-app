-- Berries Studio Module 4: authenticated AI image jobs.
-- Safe to run after the existing Studio project/storage migrations.

create table if not exists public.berries_studio_ai_image_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid not null references public.berries_studio_projects(id) on delete cascade,
  action text not null check (
    action in (
      'generate',
      'remove-background',
      'remove-object',
      'replace-background',
      'expand',
      'avatar',
      'restyle',
      'retouch'
    )
  ),
  status text not null default 'queued' check (
    status in ('queued', 'processing', 'completed', 'failed')
  ),
  prompt text,
  model text,
  input_metadata jsonb not null default '{}'::jsonb,
  output_storage_path text,
  output_metadata jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists berries_studio_ai_image_jobs_user_created_idx
  on public.berries_studio_ai_image_jobs (user_id, created_at desc);

create index if not exists berries_studio_ai_image_jobs_project_created_idx
  on public.berries_studio_ai_image_jobs (project_id, created_at desc);

alter table public.berries_studio_ai_image_jobs enable row level security;

drop policy if exists "studio ai image jobs select own" on public.berries_studio_ai_image_jobs;
create policy "studio ai image jobs select own"
  on public.berries_studio_ai_image_jobs
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "studio ai image jobs insert own" on public.berries_studio_ai_image_jobs;
create policy "studio ai image jobs insert own"
  on public.berries_studio_ai_image_jobs
  for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1
      from public.berries_studio_projects project
      where project.id = project_id
        and project.user_id = auth.uid()
        and project.status <> 'deleted'
    )
  );

drop policy if exists "studio ai image jobs update own" on public.berries_studio_ai_image_jobs;
create policy "studio ai image jobs update own"
  on public.berries_studio_ai_image_jobs
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

revoke all on public.berries_studio_ai_image_jobs from anon;
grant select, insert, update on public.berries_studio_ai_image_jobs to authenticated;

-- Keep generated PNG assets accepted by the existing public Studio bucket.
update storage.buckets
set allowed_mime_types = (
  select array(
    select distinct mime
    from unnest(
      coalesce(allowed_mime_types, array[]::text[])
      || array['image/png', 'image/jpeg', 'image/webp']::text[]
    ) as mime
  )
)
where id = 'berries-studio-assets';
