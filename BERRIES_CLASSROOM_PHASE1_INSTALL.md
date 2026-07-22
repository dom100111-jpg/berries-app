# Berries Classroom OS — Phase 1 installation

This package completes the Phase 1 classroom foundation inside the uploaded Expo 54 project. Copy the files with their folders intact. Replace the old files when your computer asks.

## 1. Install the native classroom media modules

After replacing the supplied `package.json` and `package-lock.json`, run from the Berries project root:

```bash
npm install --legacy-peer-deps
```

The new/updated native packages are:

```bash
npm install @livekit/react-native@2.11.1 @livekit/react-native-expo-plugin@1.0.2 @livekit/react-native-webrtc@144.1.1 @config-plugins/react-native-webrtc@13.0.0 livekit-client@2.20.1 expo-font@~14.0.12 expo@~54.0.36 expo-updates@~29.0.19 --legacy-peer-deps
```

`@config-plugins/react-native-webrtc@13.0.0` is intentional because the app is on Expo SDK 54. The project already has an older `lucide-react-native` peer declaration, so `--legacy-peer-deps` is required until that existing dependency is upgraded.

LiveKit uses native WebRTC code. It does not work in Expo Go. After installing, create a new development or production build.

## 2. Run the database migration

Open Supabase Dashboard → SQL Editor → New query. Paste and run the complete file:

```text
supabase/migrations/20260716000100_berries_classroom_phase1.sql
```

Run it only after the existing Private Teacher migrations `20260701000006` and `20260701000026`.

The migration adds participant presence, live media state, hand raising, reactions, saved video-bubble layout, board locking, reliable action IDs, snapshots, permissions, indexes, RLS, teacher-only controls and the Phase 1 RPC functions.

## 3. Create LiveKit credentials

Create a LiveKit Cloud project or use a self-hosted LiveKit server. Copy its WebSocket URL, API key and API secret.

Set the secrets in Supabase from the project root:

```bash
npx supabase login
npx supabase link --project-ref YOUR_SUPABASE_PROJECT_REF
npx supabase secrets set LIVEKIT_URL=wss://YOUR-LIVEKIT-HOST LIVEKIT_API_KEY=YOUR_KEY LIVEKIT_API_SECRET=YOUR_SECRET
```

Never put the LiveKit API secret in `app.json`, `.env`, React Native code or the database.

## 4. Deploy the secure media functions

```bash
npx supabase functions deploy classroom-media-token
npx supabase functions deploy classroom-media-control
```

`classroom-media-token` verifies that the signed-in user belongs to the lesson before creating a short-lived room token. `classroom-media-control` verifies the teacher before server-enforced mute, camera-disable or removal actions.

## 5. Rebuild the app

The supplied `app.json` already registers both native plugins and the supplied root layout calls `registerGlobals()`.

For an iOS development build:

```bash
npx expo-doctor
eas build --platform ios --profile development --clear-cache
```

For the production/TestFlight build:

```bash
eas build --platform ios --profile production --auto-submit --clear-cache
```

Build again whenever a native package or native plugin changes. Normal TypeScript/TSX changes can use the development server after this first rebuild.

## 6. Open the classroom correctly

The Private Teacher service owns lesson booking and scheduling. A classroom must be opened from a real scheduled lesson:

```text
Teacher Dashboard → Lesson → Open Classroom
Student request tracking → Rejoin Classroom
```

The service passes `classroomId` to `classroom-v1.tsx`. The route only launches `LiveClassroomScreen`; all board and classroom behavior is owned by `src/BerriesClassroom/`.

## 7. Verification command

The Phase 1 files have their own compile target so unrelated existing Ride errors do not hide classroom errors:

```bash
npx tsc -p tsconfig.classroom.json
```

This command must finish without a TypeScript error.

## Phase 1 boundary

Included: infinite vector board, ten templates, pan/zoom/pinch, pencil, highlighter, eraser, shapes, text, laser, selection, move, resize, live stroke previews, ownership, personal/class history, persistence, reconnect queue, snapshots, active video bubbles, audio, hand raising, reactions, chat, presence and teacher management.

Not included: AI, games, search gateway, materials studio, recording, screen sharing, homework, grading or school administration. Those remain locked outside Phase 1.
