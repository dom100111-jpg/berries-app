-- Berries Classroom OS — Phase 2 verification
-- Run this in Supabase SQL Editor after the Phase 2 migration.
-- Every row in the `passed` column must be true.

with checks(test, passed, detail) as (
  values
    (
      'Phase 2 tables',
      (select count(*) = 5 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relname in (
         'berries_teacher_classroom_material_folders',
         'berries_teacher_classroom_materials',
         'berries_teacher_classroom_material_shares',
         'berries_teacher_classroom_material_progress',
         'berries_teacher_classroom_presentations'
       )),
      '5 required tables'
    ),
    (
      'Participant permissions',
      (select count(*) = 4 from information_schema.columns
       where table_schema = 'public' and table_name = 'berries_teacher_classroom_participants'
         and column_name in ('can_chat', 'can_share_materials', 'can_present', 'can_screen_share')),
      'chat, material, presentation and screen-share permissions'
    ),
    (
      'Phase 2 chat fields',
      (select count(*) = 7 from information_schema.columns
       where table_schema = 'public' and table_name = 'berries_teacher_classroom_messages'
         and column_name in ('attachment_material_id', 'attachment_name', 'attachment_mime_type', 'reply_to_id', 'pinned_at', 'pinned_by', 'reactions')),
      'attachments, replies, pins and reactions'
    ),
    (
      'Phase 2 RPCs',
      (select count(distinct p.proname) = 14 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname in (
         'can_access_teacher_classroom_material_phase2',
         'get_teacher_classroom_materials_phase2',
         'create_teacher_classroom_material_folder_phase2',
         'create_teacher_classroom_material_phase2',
         'share_teacher_classroom_material_phase2',
         'delete_teacher_classroom_material_phase2',
         'get_teacher_classroom_material_progress_phase2',
         'save_teacher_classroom_material_progress_phase2',
         'set_teacher_classroom_presentation_phase2',
         'manage_teacher_classroom_phase2_permissions',
         'send_teacher_classroom_message_phase2',
         'pin_teacher_classroom_message_phase2',
         'react_teacher_classroom_message_phase2',
         'get_teacher_classroom_phase2_healthcheck'
       )),
      '14 permission-aware RPC functions'
    ),
    (
      'Private file bucket',
      exists (select 1 from storage.buckets where id = 'berries-classroom-files' and public = false and file_size_limit = 104857600),
      'private bucket with a 100 MB limit'
    ),
    (
      'Storage RLS policies',
      (select count(*) >= 3 from pg_policies where schemaname = 'storage' and tablename = 'objects'
       and policyname in (
         'classroom users upload own phase2 files',
         'classroom users read authorized phase2 files',
         'classroom users delete own phase2 files'
       )),
      'upload, authorized-read and owner-delete policies'
    ),
    (
      'Realtime publication',
      (select count(*) = 3 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public'
         and tablename in (
           'berries_teacher_classroom_material_shares',
           'berries_teacher_classroom_presentations',
           'berries_teacher_classroom_messages'
         )),
      'shares, presentations and chat are realtime'
    ),
    (
      'RLS enabled',
      (select count(*) = 5 from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relrowsecurity
         and c.relname in (
           'berries_teacher_classroom_material_folders',
           'berries_teacher_classroom_materials',
           'berries_teacher_classroom_material_shares',
           'berries_teacher_classroom_material_progress',
           'berries_teacher_classroom_presentations'
         )),
      'RLS is enabled on all 5 Phase 2 tables'
    )
)
select test, passed, detail
from checks
order by test;

select get_teacher_classroom_phase2_healthcheck() as phase2_healthcheck;
