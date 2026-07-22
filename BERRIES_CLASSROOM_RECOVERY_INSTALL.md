# Berries Classroom recovery installation

This recovery package fixes the reported regressions without replacing the working Phase 1 classroom engine.

## What this package fixes

- Final strokes, erasing, templates and board objects use one durable action log plus acknowledged realtime broadcast.
- Old lesson chat uses the secured classroom RPC instead of writing directly to a protected table.
- Live chat keeps the existing language chooser, original/translated preview, send-choice controls and per-message **T** translation action.
- PDF/image/audio/video uploads use the repaired private classroom Storage bucket and policies.
- Every listed built-in teaching tool renders real vector content instead of a title placeholder.
- Selecting an editable board object shows a red **X** on the object and keeps the Delete action bar.
- **Type on board** uses the keyboard directly over the infinite board and wraps at the visible screen edge. It does not open an A4 page.
- The main **Display** button is no longer device screen capture. It creates a six-digit code, link and QR for a read-only TV/laptop/projector display.
- The missing `cancel_teacher_request` RPC and the old lesson-chat permission failure are repaired.

## Important boundary

This is a recovery/stabilization release. Google/search, external games, AI, homework, grading and lesson recording are not silently represented as finished. They belong to the next product phase after this classroom passes the two-device test.

## 1. Back up the current working project

Keep a copy of the project that is currently installed. Then copy the recovery ZIP over the project root with folders intact. Replace only files supplied by the ZIP.

## 2. Run the cumulative repair SQL first

In Supabase Dashboard → SQL Editor → New query, run the complete file:

```text
supabase/migrations/20260720000100_berries_classroom_recovery_and_display.sql
```

Run the whole file once. It ends with `notify pgrst, 'reload schema'`, so the missing cancel function becomes visible to the API immediately.

## 3. Install the updated JavaScript package

From the Berries project root:

```bash
npm install --legacy-peer-deps
```

The only new dependency is `react-native-qrcode-svg`. It uses the existing `react-native-svg` installation.

## 4. Deploy the connected-display web page

The TV/projector view is deliberately a small separate web app. Do not export the entire Berries mobile app for web.

```bash
cd connected-display-web
npm install
npx vercel --prod
```

Copy the production URL returned by Vercel. Return to the Berries project root and make it available to the production build:

```bash
npx eas-cli@latest env:create --name EXPO_PUBLIC_CLASSROOM_DISPLAY_URL --value https://YOUR-DISPLAY-DOMAIN.vercel.app --environment production --visibility plaintext
```

For a local `.env` development build, the equivalent line is:

```text
EXPO_PUBLIC_CLASSROOM_DISPLAY_URL=https://YOUR-DISPLAY-DOMAIN.vercel.app
```

This value is public and is not a secret.

## 5. Verify before paying for a build

Run both commands from the Berries project root:

```bash
npx tsc -p tsconfig.classroom.json
npx expo-doctor
```

Expected results:

- TypeScript finishes without an error.
- Expo Doctor reports `18/18 checks passed`.

## 6. Make one iOS/TestFlight build

Only after the SQL, display deployment, environment value and verification commands are complete:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit --clear-cache
```

## 7. Required two-device test

Use a real teacher account on device A and the booked student account on device B.

1. Teacher draws one complete word. The student must see the preview and the final word must remain.
2. Teacher changes the board template. Both devices must show the same template without losing objects.
3. Teacher adds Alphabet Cards. Both devices must show A–Z cards, not the words “Alphabet Cards”.
4. Teacher selects the object and taps its red X. It must disappear on both devices.
5. Teacher grants the student board permission. Student writes; both devices retain the stroke. Teacher revokes permission and the student can no longer edit.
6. Teacher chooses Text → Type on board, taps the board and types enough words to reach the right edge. Text must wrap downward with no A4 popup.
7. Upload a small PDF under 6 MB, share it with the class and open it on both devices.
8. Send a live-class message and an old lesson-detail message. Both must remain after leaving and reopening.
   In live chat, choose two languages, preview the original and translation, send either version, and verify the **T** action remains on delivered messages.
9. Teacher taps Display → Create display code. Open the QR/link on a laptop or enter the six-digit code. The laptop must follow board writing and templates but cannot control the classroom.
10. Cancel a separate open lesson request and confirm the missing-function error is gone.

If a test fails, take one screenshot and include the exact numbered test. Do not make another paid build before correcting that failing path.
