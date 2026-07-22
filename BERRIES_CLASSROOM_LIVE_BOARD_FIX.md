# Berries Classroom — live board final-action repair

## Confirmed cause

The moving line seen by the student was only the temporary stroke preview. When the teacher lifted their finger, the final `object.add` RPC failed because `is_teacher_classroom_teacher(uuid, uuid)` was missing. The preview then closed, leaving the student's board blank.

## Install in this order

1. Copy the replacement ZIP into the project with folders intact.
2. In Supabase SQL Editor, run:

   `supabase/migrations/20260717000200_berries_classroom_phase1_live_board_fix.sql`

3. Confirm SQL Editor says `Success. No rows returned`.
4. No npm package installation is required.
5. Run `npx tsc -p tsconfig.classroom.json`.
6. Build and submit the updated app:

   `npx eas-cli@latest build -p ios -e production --auto-submit`

## Required two-device test

Use a new lesson/classroom after installing the same new TestFlight build on both devices.

1. Teacher writes `SANDILE` without pausing.
2. Student must see the moving preview and the complete word must remain after every pointer release.
3. Teacher switches Plain → Grid → Dots → Cartesian. Both devices must change immediately and existing writing must remain.
4. Teacher erases two strokes. They must disappear from both devices.
5. Teacher opens Classroom management and enables `Board access: can write` for one student. No missing-function error may appear.
6. Student writes; the final stroke must remain on both devices.
7. Teacher leaves and rejoins. The board objects and selected template must restore.

## About physical pencils and pens

An iPhone or iPad capacitive screen cannot safely detect a normal pencil, ink pen, or sharp object. Use a compatible capacitive stylus or Apple Pencil on supported iPads. Do not use a sharp object because it can damage the screen. The classroom drawing engine already accepts stylus/pointer input exposed by iOS.
