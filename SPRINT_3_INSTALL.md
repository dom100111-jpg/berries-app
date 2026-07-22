# Berries Private Teacher — Sprint 3 Installation

This patch contains **only the Private Teacher files changed for Sprint 3 Modules 1–4**. It does not contain the full Berries project and does not touch Ride, Marketplace, Clothing, Wallet, or other services.

## What Sprint 3 adds

### Module 1 — Reliable live classroom synchronization
- Realtime connection state: connecting, online, reconnecting, and offline.
- Automatic reconnect with increasing retry delays.
- Manual **tap to retry** from the classroom header.
- Durable board outbox remains active while the connection is unavailable.
- Periodic board/chat/material/presentation reconciliation after missed websocket frames.
- Attendance heartbeat while the app is active.

### Module 2 — Student collaboration and teacher control
- Teacher can force all students to follow the teacher's board camera, layout, and presentation.
- Existing draw, speak, chat, file, presentation, screen-share, mute, and camera permissions remain teacher-controlled.
- Student connection time is shown in Classroom Management.
- Join, reconnect, heartbeat, and leave attendance events are recorded.

### Module 3 — Live teaching tools
- Native PDF page and zoom synchronization continues through the durable presentation table.
- Classroom chat, translation, file attachments, shared board tools, and materials stay synchronized.
- Classroom resource/game layers are now saved in the database instead of relying only on temporary broadcast messages.

### Module 4 — Recovery and Connected Display
- Last local layout, teacher-follow choice, and open material are restored after reopening the classroom.
- Shared layout, forced-follow setting, and open resource/game layers are restored after reconnect/rejoin.
- Connected Display payload now includes presentation and durable live-state data.
- Connected Display can recover board, presentation, layout, and resource state after browser refresh.

## Files to copy

Copy the included folders into the root of your existing `berries-work` project:

- `src/BerriesClassroom/`
- `supabase/migrations/`

On Mac choose **Merge**, then **Replace** for files with the same names. On Windows choose **Replace the files in the destination**.

Do not paste the files into `app/` or into a second nested `berries-work` folder.

## Required Supabase SQL

Run this file in the Supabase SQL Editor:

`supabase/migrations/20260721000100_berries_classroom_sprint3_live_teaching.sql`

In Supabase:

1. Open the project.
2. Select **SQL Editor**.
3. Open the SQL file from this patch and copy all its contents.
4. Paste it into a new query.
5. Press **Run**.
6. Confirm the query ends with `Success. No rows returned` or another successful completion message.

The migration creates the durable classroom live-state table, RLS policies, teacher-only save RPC, member read RPC, attendance report RPC, Realtime publication, and Connected Display recovery response.

## Packages

Sprint 3 adds **no new npm package**. The project already contains the packages used by these files, including Supabase Realtime, AsyncStorage, LiveKit, `react-native-pdf`, and the existing Connected Display code.

You do not need to run `npm install` only because of this patch. Run it only when your local `node_modules` folder is missing or your package lock requires restoration:

```bash
npm install
```

## Rebuild instructions

Because Sprint 3 does not introduce a new native package, an existing development build can normally reload the JavaScript changes. If Metro has stale code, stop it and run:

```bash
npx expo start --clear
```

Use your existing Expo development build. Expo Go is not suitable for the project's LiveKit and native PDF setup.

## Test checklist

1. Teacher and student enter the same scheduled Private Teacher classroom.
2. Teacher draws; student sees the final object immediately.
3. Disconnect the student's internet briefly; reconnect and confirm the board catches up.
4. Teacher opens Classroom Management and enables **Keep students with teacher**.
5. Teacher pans/zooms the board; student follows the teacher.
6. Teacher presents a PDF and changes page/zoom; student follows.
7. Teacher opens a web resource or classroom game; student sees it and it returns after rejoining.
8. Send chat messages, translate one, and attach a classroom file.
9. Start Connected Display; confirm the board and open resources update.
10. Refresh the display browser and confirm the latest durable classroom state is recovered.

## TypeScript verification

The Private Teacher classroom TypeScript target was checked with:

```bash
tsc -p tsconfig.classroom.json --pretty false
```

It completed without TypeScript errors for this patch.
