# Berries Classroom Phase 2 stabilization

This correction package fixes the tested Phase 2 classroom build without replacing the working Phase 1 media and board foundation.

## What is corrected

- Durable chat: the sending device commits the RPC result immediately, every reconnect reloads the database conversation, and Realtime still updates all other devices.
- The existing Berries `ConversationHelper` is used inside class chat. It provides the language picker, original and translated drafts, separate send choices, media picking, and a visible **T** translation button on every message.
- Board recovery now hydrates the last snapshot and only replays actions created after that snapshot. Local recovery is updated after each committed board action.
- Uploads are verified in Storage before a material record is created. A secure Edge Function verifies classroom membership, the database material and the exact Storage object before returning a signed URL.
- The document viewer and classroom use iOS safe-area boundaries so controls do not sit under the Dynamic Island, status bar or home indicator.
- The one-second full-classroom rerender was removed to prevent the teacher screen freezing.
- Selected board objects have a visible red **×** above the top-right corner for immediate removal.
- Teaching tools now draw actual vector learning content instead of title-only placeholders, including A–Z alphabet cards, number/shape/sight-word cards, calculator keys, clock, periodic-table cells, music staff and subject diagrams.

## Install the correction

Copy the correction files over the project with their folders intact. Then run from the project root:

```bash
npm install --legacy-peer-deps
npx tsc -p tsconfig.classroom.json
npx expo-doctor
```

The TypeScript command must finish without an error.

## Run the SQL

In Supabase Dashboard → SQL Editor, run the complete file:

```text
supabase/migrations/20260719000100_berries_classroom_phase2_stabilization.sql
```

Run it after `20260718000100_berries_classroom_phase2.sql`. It adds authenticated durable loaders for class messages and the saved whiteboard state, and confirms Realtime publication/replica identity.

## Deploy the material-link function

From the linked Supabase project root:

```bash
npx supabase functions deploy classroom-material-url
```

No additional secret is required. Supabase supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` to the Edge Function.

## Build

These corrections do not add a new native module. They can be tested in an existing development build with Metro. For a new TestFlight build use the current EAS CLI syntax:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit --clear-cache
```

## Required two-device test

1. Sign in as teacher on device A and student on device B, then join the same scheduled classroom.
2. Send original and translated messages from both devices. Confirm they remain after closing/reopening chat and after rejoining. Tap **T** on old messages.
3. Upload a new PDF or image after deploying the function. Open it on both devices. Old rows whose Storage object is genuinely missing must be uploaded again.
4. Change board template, write, insert alphabet cards and calculator, then select an item and tap the red **×**.
5. Leave only the teacher, wait ten seconds, then rejoin. Confirm template, writing and objects match the student board.
6. Open/present a document and show the keyboard. Confirm the close, present/stop, page, search and note controls remain inside the safe screen area.

Do not proceed to later Phase 2 expansion until all six tests pass on physical devices.
