-- Berries Studio marketplace templates + final render sync.
-- Safe to run after Studio Module 5 render jobs.

create extension if not exists pgcrypto;

create table if not exists public.berries_studio_templates (
  id text primary key,
  title text not null,
  category text not null default 'For you',
  project_type text not null,
  aspect_ratio numeric not null default 1,
  accent text not null default '#111827',
  description text not null default '',
  preview_url text,
  preview_thumbnail_url text,
  preview_storage_path text,
  preview_asset_key text,
  creator_label text,
  usage_count integer not null default 0,
  tags text[] not null default '{}'::text[],
  manifest jsonb not null default '{}'::jsonb,
  is_featured boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 1000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint berries_studio_templates_category_check check (category in ('For you','Story','Social','Product','Education','Vlog')),
  constraint berries_studio_templates_type_check check (project_type in ('image','video')),
  constraint berries_studio_templates_ratio_check check (aspect_ratio > 0),
  constraint berries_studio_templates_usage_check check (usage_count >= 0)
);

create index if not exists berries_studio_templates_active_sort_idx
  on public.berries_studio_templates(is_active, sort_order asc, created_at desc);
create index if not exists berries_studio_templates_category_sort_idx
  on public.berries_studio_templates(category, sort_order asc)
  where is_active;

create or replace function public.berries_studio_templates_set_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_catalog
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists berries_studio_templates_updated_at_trigger
  on public.berries_studio_templates;
create trigger berries_studio_templates_updated_at_trigger
before update on public.berries_studio_templates
for each row execute function public.berries_studio_templates_set_updated_at();

alter table public.berries_studio_templates enable row level security;

drop policy if exists berries_studio_templates_public_select
  on public.berries_studio_templates;
create policy berries_studio_templates_public_select
on public.berries_studio_templates for select
to anon, authenticated
using (is_active);

revoke all on public.berries_studio_templates from anon;
revoke all on public.berries_studio_templates from authenticated;
grant select on public.berries_studio_templates to anon, authenticated;

insert into public.berries_studio_templates (
  id,
  title,
  category,
  project_type,
  aspect_ratio,
  accent,
  description,
  preview_asset_key,
  creator_label,
  usage_count,
  tags,
  is_featured,
  sort_order,
  manifest
) values
(
  'weekend-vlog',
  'Weekend vlog',
  'Vlog',
  'video',
  9.0 / 16.0,
  '#0f172a',
  'Vertical vlog cover with a clean opening title.',
  'weekend-vlog',
  'Vlog Templates',
  1600000,
  array['vlog','weekend','recap','autocut'],
  true,
  10,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'WEEKEND', 'x', 0.5, 'y', 0.22, 'size', 'large',
      'color', '#ffffff', 'background', false, 'align', 'center', 'fontStyle', 'bold'
    ),
    'video', jsonb_build_object(
      'playbackRate', 1, 'muted', false, 'trimStartSeconds', 0,
      'trimEndSeconds', null, 'coverTimeSeconds', 0
    )
  )
),
(
  'fast-recap',
  'Fast recap',
  'Vlog',
  'video',
  9.0 / 16.0,
  '#111827',
  'A faster vertical recap for short videos.',
  'fast-recap',
  'Vlog Templates',
  842000,
  array['recap','short','fast','autocut'],
  false,
  20,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'QUICK RECAP', 'x', 0.5, 'y', 0.14, 'size', 'medium',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'bold'
    ),
    'video', jsonb_build_object(
      'playbackRate', 1.25, 'muted', false, 'trimStartSeconds', 0,
      'trimEndSeconds', null, 'coverTimeSeconds', 0
    )
  )
),
(
  'clean-story',
  'Clean story',
  'Story',
  'image',
  9.0 / 16.0,
  '#111827',
  'Full-screen story with a movable bottom title.',
  'clean-story',
  'Story Templates',
  129400,
  array['story','photo','vertical'],
  false,
  30,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'YOUR STORY', 'x', 0.5, 'y', 0.82, 'size', 'large',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'bold'
    )
  )
),
(
  'product-focus',
  'Product focus',
  'Product',
  'image',
  4.0 / 5.0,
  '#1f2937',
  'Portrait product layout with a strong headline.',
  'product-focus',
  'Marketing Templates',
  77200,
  array['product','marketing','shop'],
  false,
  40,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'NEW COLLECTION', 'x', 0.5, 'y', 0.12, 'size', 'medium',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'bold'
    )
  )
),
(
  'quote-card',
  'Quote card',
  'Social',
  'image',
  1.0,
  '#111827',
  'Square quote post with centered text.',
  'quote-card',
  'Social Templates',
  48600,
  array['quote','social','square'],
  false,
  50,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'YOUR WORDS MATTER', 'x', 0.5, 'y', 0.5, 'size', 'large',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'serif'
    )
  )
),
(
  'lesson-highlight',
  'Lesson highlight',
  'Education',
  'image',
  4.0 / 5.0,
  '#0f172a',
  'Teacher-friendly portrait announcement.',
  'lesson-highlight',
  'Learning Templates',
  25800,
  array['lesson','class','education'],
  false,
  60,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'TODAY WE LEARNED', 'x', 0.5, 'y', 0.16, 'size', 'medium',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'bold'
    )
  )
),
(
  'before-class',
  'Class reminder',
  'Education',
  'video',
  9.0 / 16.0,
  '#1e293b',
  'Vertical class reminder with a clear title.',
  'before-class',
  'Learning Templates',
  12100,
  array['class','education','reminder'],
  false,
  70,
  jsonb_build_object(
    'textOverlay', jsonb_build_object(
      'text', 'CLASS STARTS SOON', 'x', 0.5, 'y', 0.18, 'size', 'medium',
      'color', '#ffffff', 'background', true, 'align', 'center', 'fontStyle', 'bold'
    )
  )
),
(
  'cinematic-title',
  'Cinematic title',
  'Vlog',
  'video',
  16.0 / 9.0,
  '#09090b',
  'Landscape cinematic opening title.',
  'cinematic-title',
  'Vlog Templates',
  93000,
  array['cinematic','film','wide'],
  false,
  80,
  jsonb_build_object(
    'canvas', jsonb_build_object('aspectRatio', 16.0 / 9.0, 'fit', 'cover', 'background', '#000000'),
    'textOverlay', jsonb_build_object(
      'text', 'A BERRIES FILM', 'x', 0.5, 'y', 0.5, 'size', 'large',
      'color', '#ffffff', 'background', false, 'align', 'center', 'fontStyle', 'serif'
    )
  )
)
on conflict (id) do update
set
  title = excluded.title,
  category = excluded.category,
  project_type = excluded.project_type,
  aspect_ratio = excluded.aspect_ratio,
  accent = excluded.accent,
  description = excluded.description,
  preview_asset_key = excluded.preview_asset_key,
  creator_label = excluded.creator_label,
  usage_count = excluded.usage_count,
  tags = excluded.tags,
  is_featured = excluded.is_featured,
  is_active = true,
  sort_order = excluded.sort_order,
  manifest = excluded.manifest;

create or replace function public.berries_studio_sync_completed_render_job()
returns trigger
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
begin
  if new.status = 'completed' and nullif(btrim(coalesce(new.output_url, '')), '') is not null then
    update public.berries_studio_projects project
    set
      rendered_url = new.output_url,
      rendered_storage_path = new.output_storage_path,
      width = coalesce(new.output_width, project.width),
      height = coalesce(new.output_height, project.height),
      duration_ms = coalesce(new.output_duration_ms, project.duration_ms),
      edit_manifest = jsonb_set(
        jsonb_set(
          jsonb_set(
            jsonb_set(
              jsonb_set(
                coalesce(project.edit_manifest, '{}'::jsonb),
                '{export}',
                coalesce(project.edit_manifest->'export', '{}'::jsonb),
                true
              ),
              '{export,settings}',
              coalesce(new.settings, '{}'::jsonb),
              true
            ),
            '{export,useRenderedFile}',
            'true'::jsonb,
            true
          ),
          '{export,lastJobId}',
          to_jsonb(new.id::text),
          true
        ),
        '{export,lastRenderedAt}',
        to_jsonb(coalesce(new.completed_at, now())::text),
        true
      )
    where project.id = new.project_id
      and project.user_id = new.user_id;
  end if;
  return new;
end;
$$;

drop trigger if exists berries_studio_render_jobs_sync_project_trigger
  on public.berries_studio_render_jobs;
create trigger berries_studio_render_jobs_sync_project_trigger
after insert or update of status, output_url, output_storage_path, output_width, output_height, output_duration_ms
on public.berries_studio_render_jobs
for each row
when (new.status = 'completed')
execute function public.berries_studio_sync_completed_render_job();
