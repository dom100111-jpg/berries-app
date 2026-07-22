# Berries Classroom OS — Phase 2 installation and deployment

This update is built on the latest working Phase 1 project. Use either the
paste-over update ZIP or the complete-project ZIP, not both. Keep the folder
structure exactly as supplied and replace files when your computer asks.

## 1. Back up and copy the files

1. Make a copy of the current Berries project.
2. Open the downloaded ZIP.
3. Copy its contents into the Berries project root.
4. Confirm that `src/BerriesClassroom/`, `targets/` and `supabase/` remain at
   the project root.

The update does not replace the Private Teacher request, booking or lesson
workflow. It extends the classroom launched by a real accepted lesson.

## 2. Install the packages

Open Terminal in the Berries project root and run:

```bash
npm install --legacy-peer-deps
```

Phase 2 adds these direct packages to the existing Phase 1 media stack:

- `tus-js-client@4.3.1` for resumable large-file uploads.
- `@bacons/apple-targets@4.0.7` for the iOS Broadcast Upload Extension.

The supplied `package.json` and `package-lock.json` already contain them. Do
not run a second package-install command unless `npm install` reports that a
package is missing.

## 3. Run the Phase 2 database migration

In Supabase Dashboard, open **SQL Editor → New query**, paste the complete
contents of this file and run it:

```text
supabase/migrations/20260718000100_berries_classroom_phase2.sql
```

Run it after both classroom Phase 1 files:

```text
20260716000100_berries_classroom_phase1.sql
20260717000100_berries_classroom_phase1_stabilization.sql
```

The Phase 2 migration creates the materials, folder, sharing, reading-progress
and presentation data model; private Storage bucket; RLS policies; Realtime
publication; chat attachments/replies/reactions/pins; student permissions; and
the permission-aware RPC functions. It also strengthens final whiteboard
object authorization.

After the migration succeeds, run:

```text
supabase/verification/berries_classroom_phase2_verify.sql
```

Every row in the `passed` column must say `true`, and the health check must say
`"phase2Ready": true`.

## 4. Deploy the Edge Functions

From the project root, link the correct Supabase project if it is not already
linked:

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
```

Deploy the three classroom functions:

```bash
npx supabase functions deploy classroom-media-token
npx supabase functions deploy classroom-media-control
npx supabase functions deploy classroom-translate
```

The existing Phase 1 LiveKit secrets remain required:

```text
LIVEKIT_URL
LIVEKIT_API_KEY
LIVEKIT_API_SECRET
```

For chat translation, `classroom-translate` first uses Azure Translator when
these secrets are present:

```bash
npx supabase secrets set AZURE_TRANSLATOR_KEY=YOUR_KEY AZURE_TRANSLATOR_REGION=YOUR_REGION
```

You may also set `AZURE_TRANSLATOR_ENDPOINT`. If no Azure key is present, the
function uses the existing Berries `translate` Edge Function. At least one of
those translation providers must be configured for the **Translate** button.
No provider secret belongs in `app.json` or React Native source code.

## 5. Add the Apple Team ID before an iOS build

The iOS screen-share target must be signed by the same Apple Developer team as
the app. Find the 10-character Team ID in Apple Developer membership details or
Xcode account details. Add it inside `expo.ios` in `app.json`:

```json
"ios": {
  "appleTeamId": "YOUR10CHARID",
  "supportsTablet": true
}
```

Do not put a placeholder into a real build. The Team ID is account-specific,
so it cannot be supplied in this package. Keep the supplied app bundle ID,
broadcast-extension bundle ID and App Group synchronized if you later rename
the application.

## 6. Verify the project

Run:

```bash
npx tsc -p tsconfig.classroom.json
npx expo-doctor
```

The classroom TypeScript command must finish with no error. Expo Doctor should
finish with all checks passing after the Apple Team ID is present.

## 7. Build a new native app

LiveKit WebRTC and iOS screen sharing are native features. They do not run in
Expo Go. A new native build is required after copying this package.

iOS development build for device testing:

```bash
npx eas-cli@latest build --platform ios --profile development --clear-cache
```

iOS production/TestFlight build:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit --clear-cache
```

Android development build:

```bash
npx eas-cli@latest build --platform android --profile development --clear-cache
```

Keep each build command on one terminal line. In particular,
`--clear-cache` is one flag; do not split it into `--clear` and `--cache`.

## 8. Open and test the classroom

Install the new build on two real devices and sign in with two different
accounts. Create and accept a real Private Teacher lesson, then enter from the
teacher and student lesson screens. Follow
`BERRIES_CLASSROOM_PHASE2_TEST_CHECKLIST.md` before calling Phase 2 released.

## Native rebuild rule

Build again whenever `package.json`, `app.json`, a config plugin or anything in
`targets/` changes. Ordinary TypeScript/TSX changes can be delivered through
the normal development server or your configured Expo Updates process after a
compatible native build exists.

