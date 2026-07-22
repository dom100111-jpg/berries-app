-- Berries Studio Module 3: audio, speech and captions.
-- Safe to run after the Studio Module 2 timeline migration.

create extension if not exists pgcrypto;

create table if not exists public.berries_studio_audio_jobs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.berries_studio_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  status text not null default 'processing',
  model text,
  source_language text,
  target_language text,
  input_metadata jsonb not null default '{}'::jsonb,
  output_metadata jsonb not null default '{}'::jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  constraint berries_studio_audio_jobs_action_check
    check (action in ('transcribe', 'translate', 'tts')),
  constraint berries_studio_audio_jobs_status_check
    check (status in ('processing', 'completed', 'failed'))
);

create index if not exists berries_studio_audio_jobs_user_created_idx
  on public.berries_studio_audio_jobs(user_id, created_at desc);
create index if not exists berries_studio_audio_jobs_project_created_idx
  on public.berries_studio_audio_jobs(project_id, created_at desc);

alter table public.berries_studio_audio_jobs enable row level security;

drop policy if exists berries_studio_audio_jobs_owner_select
  on public.berries_studio_audio_jobs;
create policy berries_studio_audio_jobs_owner_select
on public.berries_studio_audio_jobs for select to authenticated
using (user_id = auth.uid());

drop policy if exists berries_studio_audio_jobs_owner_insert
  on public.berries_studio_audio_jobs;
create policy berries_studio_audio_jobs_owner_insert
on public.berries_studio_audio_jobs for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1
    from public.berries_studio_projects project
    where project.id = project_id
      and project.user_id = auth.uid()
      and project.status <> 'deleted'
  )
);

drop policy if exists berries_studio_audio_jobs_owner_update
  on public.berries_studio_audio_jobs;
create policy berries_studio_audio_jobs_owner_update
on public.berries_studio_audio_jobs for update to authenticated
using (user_id = auth.uid())
with check (user_id = auth.uid());

-- Module 1/2 created this bucket with image/video MIME types only.
-- Keep the existing 500 MB limit and add the audio formats used by Module 3.
update storage.buckets
set
  public = true,
  file_size_limit = 524288000,
  allowed_mime_types = array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/heic',
    'image/heif',
    'video/mp4',
    'video/quicktime',
    'video/webm',
    'audio/mpeg',
    'audio/mp3',
    'audio/mp4',
    'audio/m4a',
    'audio/aac',
    'audio/wav',
    'audio/x-wav',
    'audio/ogg',
    'audio/webm'
  ]
where id = 'berries-studio-assets';
