# Berries Chat Call Ringtone + Realtime Hotfix

This hotfix is for the Module 5 project. It fixes:

- Caller ringback continuing after the other participant answers.
- Incoming ringtone continuing because audio creation and cleanup raced each other.
- `Calling…` versus `Ringing…` state detection.
- A brief `Connected` state followed by `In call`.
- The `cannot add postgres_changes callbacks ... after subscribe()` popup after leaving a call.
- Duplicate Chat screens/channels after ending or declining a call.

No new npm package is required.

## 1. Back up your current project

```bash
cd ~/Desktop
cp -R berries-work-module5-clean berries-work-module5-before-call-hotfix
```

Adjust the folder name if your project has another name.

## 2. Copy the patch files

Copy every file and folder from this patch into the root of the Module 5 project. Choose **Replace** or **Merge** when macOS asks.

The patch must replace these six source files and add one migration:

```text
app/company-stack/chat/[conversationId].tsx
src/BerriesChat/ChatCallTypes.ts
src/BerriesChat/ChatCallEngine.ts
src/BerriesChat/ChatIncomingCallScreen.tsx
src/BerriesChat/ChatCallRoom.tsx
src/BerriesChat/ChatCallScreen.tsx
supabase/migrations/20260804000100_berries_chat_call_state_hotfix.sql
```

## 3. Apply the SQL migration

From the project root:

```bash
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
```

Approve the migration when prompted.

Alternative: open Supabase Dashboard → SQL Editor and run:

```text
supabase/migrations/20260804000100_berries_chat_call_state_hotfix.sql
```

Run the migration only once.

## 4. Restart the local app

```bash
npx expo start -c
```

## 5. Create a new TestFlight build

Increment the iOS build number in `app.json`, then run your normal EAS build command, for example:

```bash
eas build --platform ios --profile production
```

Submit that new build to TestFlight after the build finishes.

## Required two-phone test

1. Sign in as two different users on two physical phones.
2. Keep Phone B inside Berries Chat.
3. Call Phone B from Phone A.
4. Phone A should show `Calling…` first.
5. When Phone B opens the incoming-call screen and starts ringing, Phone A should change to `Ringing…` and play ringback.
6. Answer on Phone B.
7. Both phones should briefly show `Connected`, then `In call`.
8. Ringback and ringtone must stop completely.
9. Talk for at least 20 seconds to confirm no ringing returns.
10. End the call from each side in separate tests.
11. The conversation should open without a `postgres_changes callbacks` popup.
