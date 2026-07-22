# Berries Classroom Phase 1 — Delivery Manifest

This delivery contains complete source files, not patch fragments. Copy the files into the Berries project while preserving their paths, then follow `BERRIES_CLASSROOM_PHASE1_INSTALL.md`.

## Classroom engine and interface

All files in `src/BerriesClassroom/` are part of the Phase 1 product. The module includes the session, realtime, persistence, infinite whiteboard, vector stroke/object, camera, gesture, selection, cursor, history, participant, chat, media, teacher-control, template, toolbar, and live-classroom implementations.

## Application integration

- `app/_layout.tsx`
- `app.json`
- `app/company-stack/berries-services/private-teacher/classroom-v1.tsx`
- `app/company-stack/berries-services/private-teacher/teacher/index.tsx`
- `src/services/TeacherService.ts`

## Backend

- `supabase/migrations/20260716000100_berries_classroom_phase1.sql`
- `supabase/functions/classroom-media-token/`
- `supabase/functions/classroom-media-control/`

## Dependencies and validation

- `package.json`
- `package-lock.json`
- `tsconfig.classroom.json`
- `BERRIES_CLASSROOM_PHASE1_INSTALL.md`
- `BERRIES_CLASSROOM_PHASE1_TEST_CHECKLIST.md`

## Verification completed

- Classroom TypeScript compile: passed with zero errors.
- Expo configuration/plugin resolution: passed.
- Expo Doctor: 18/18 checks passed.
- LiveKit package dependency tree: resolved.

Runtime acceptance still requires the project owner's Supabase and LiveKit credentials, deployment of the included migration/functions, a native development build, and the included two-device test checklist.
