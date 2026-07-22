# Berries Classroom OS — Phase 3 installation

This package combines the remaining Phase 2 stabilization with Phase 3 Live Teaching. Copy the project files with their folders intact.

## 1. Install packages

From the Berries project root:

```bash
npm install --legacy-peer-deps
```

Phase 3 adds native in-app PDF support with `react-native-pdf` and `react-native-blob-util`. Expo Go cannot run the complete classroom; use a native EAS build.

## 2. Run the SQL migration

In Supabase Dashboard → SQL Editor, run this complete file after the Phase 2 migration:

```text
supabase/migrations/20260719000100_berries_classroom_phase3.sql
```

It adds secure catch-up RPCs, attendance, replica identities, and verifies all classroom tables are in Supabase Realtime.

## 3. Existing functions

Keep these previously deployed functions:

```bash
npx supabase functions deploy classroom-media-token
npx supabase functions deploy classroom-media-control
npx supabase functions deploy classroom-translate
```

Keep the LiveKit secrets already configured in Supabase.

## 4. Verify and build once

```bash
npx tsc -p tsconfig.classroom.json
npx expo-doctor
npx eas-cli@latest build --platform ios --profile production --auto-submit --clear-cache
```

The new PDF modules are native, so an EAS rebuild is required. TypeScript-only updates after this build can use Expo Updates if your production profile supports them.

## 5. Two-device acceptance test

1. Open one scheduled lesson as the teacher and the same lesson as the student.
2. Draw and release the pencil. The final stroke must remain on both devices.
3. Change board templates. Both devices must change without leaving the classroom.
4. Send original and translated chat messages. They must appear immediately and every message must have the Translate button.
5. Upload and share a PDF. Open it on both devices; it must render inside Berries.
6. Present a PDF, change pages and zoom. The student must follow the teacher.
7. Start iOS screen sharing. The student sees the shared screen; the teacher sees only a compact “You are sharing” banner, not an infinite mirror.
8. Allow a student to write, then revoke permission.
9. Put either app in the background for 20 seconds, return, and confirm the board, chat, materials and presentation catch up automatically.
10. Leave and rejoin. The saved template and objects must restore.

## What this package fixes

- Removes the invalid raw WebSocket that generated `MalformedWebSocketMessage: missing key "topic"`.
- Uses Supabase Realtime for immediate events plus a 15-second durable reconciliation safety net.
- Restores snapshot plus only newer actions, preventing blank boards after rejoin.
- Immediately inserts sent chat messages locally and reconciles attachments/materials.
- Uses the existing Berries Conversation Helper for choosing language, previewing original/translation and sending either version.
- Renders PDFs natively inside the classroom.
- Prevents local screen-share mirror recursion.
- Adds direct A4-width wrapping text and movable text-box modes.
- Expands the vector shape library.
- Adds attendance/reconnect tracking.
- Removes the forced one-second full-screen rerender that could freeze controls.

## Product boundary and next phases

Phase 3 covers the live classroom. Server-side lesson recording still requires a LiveKit Egress destination and retention policy; do not expose a fake Record button before those credentials and consent rules are configured.

Phase 4 is Berries AI Teacher: lesson/worksheet/quiz generation, explanations, translation assistance and grading support.

Phase 5 is Education Ecosystem: homework, assessment, gradebook, parent portal and school administration.

Phase 6 is Berries Search and Connected Classroom: approved Google/search gateway, Wikipedia/OpenStax/Khan/NASA/Wolfram connectors, TV/projector/desktop display mode, remote cursor and school source controls.
