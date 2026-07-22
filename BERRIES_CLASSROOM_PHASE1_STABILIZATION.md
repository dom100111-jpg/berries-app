# Berries Classroom OS — Phase 1 stabilization

This update repairs the issues found during the first real two-device lesson test. It does not add Phase 2 materials, translation, attachments, shelves, AI, games, search, or recording.

## What this update fixes

- Removes the blocking `Classroom sync [object Object]` alert.
- Sends every completed vector action through a secure database RPC and a realtime broadcast.
- Synchronizes teacher board-template changes to every participant.
- Queues a change locally when the connection is interrupted and retries it on reconnect.
- Makes student board access explicit: `view only` or `can write`.
- Shows the student when the teacher has granted or removed writing access.
- Fixes lesson-review submission through a secure server-derived RPC.
- Keeps action IDs idempotent, so a database event and broadcast cannot duplicate a stroke.

## Install

1. Copy this ZIP into the project with its folders intact and replace matching files.
2. Do not replace your `.env` or LiveKit secrets. They are not included.
3. In Supabase SQL Editor, run only:

   `supabase/migrations/20260717000100_berries_classroom_phase1_stabilization.sql`

4. No new packages are needed. You do not need to repeat `npm install` if your existing installation/build is healthy.
5. Run:

   `npx tsc -p tsconfig.classroom.json`

6. Build the updated app:

   `eas build --platform ios --profile production --auto-submit --clear-cache`

The native dependencies did not change, but a new TestFlight build is the clearest way to test both devices on exactly the same classroom code.

## Two-device acceptance test

Use one teacher account and one student account in the same real accepted lesson.

1. Join the classroom on both devices. Both must show `2 present`.
2. Teacher selects Grid, Dots, Ruled, and Cartesian Plane. The student must see each background change immediately without losing objects.
3. Teacher draws 20 separate strokes, adds text, changes color, undoes, then redoes. The student must see every final object.
4. Student initially sees `Viewing the board` and cannot draw.
5. Teacher opens the person/gear button, finds the student, and enables `Board access: can write`.
6. Student sees the green permission banner and draws. Both devices must see the student's strokes and ownership.
7. Teacher switches the student back to `Board access: view only`. Student drawing tools must stop working.
8. Briefly disable network while drawing one stroke, restore it, and wait for the orange sync banner to disappear. The other device must receive the queued stroke.
9. End the lesson, reopen it, and confirm the template and all strokes restore.
10. Student submits a rating and review. It must save without an RLS error.

Phase 1 stabilization passes only when every item above succeeds on the same build.
