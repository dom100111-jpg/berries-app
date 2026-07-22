# Install Berries Chat / Stream / Call Touch-ups

This patch is based on the working project supplied after the first Chat testing build. It changes only Chat, Stream navigation, call UI, notifications, and the related Supabase support.

## 1. Paste the files

Copy the contents of this patch into the root of `berries-work`.

Choose **Merge** for folders and **Replace** for matching files.

## 2. Run the SQL

Run this entire file in Supabase SQL Editor:

`supabase/migrations/20260730000100_berries_chat_stream_call_touchups.sql`

It adds the secure `berries_chat_list_inbox()` function used to populate the Chats list and confirms Realtime access for messages, attachments, typing, and presence.

The earlier complete Chat repair SQL must already have run successfully.

## 3. Redeploy the message notification function

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
npx supabase functions deploy chat-message-notify
```

The existing `chat-call-token` and `chat-call-notify` functions remain in use and do not need redeployment for this patch.

## 4. Validate JavaScript bundling

```bash
npm install --legacy-peer-deps
npx expo export --platform ios
```

Do not submit another build until the export succeeds.

## 5. Build once

This patch updates the app version/runtime to `1.0.1` and adds the native notification sound generated from the existing `assets/sounds/request.mp3`, and adds iOS background notification configuration. Therefore, one new native/TestFlight build is required:

```bash
npx eas-cli@latest build \
  --platform ios \
  --profile production \
  --clear-cache \
  --auto-submit
```

The patch also assigns the `production` EAS Update channel. After this new build is installed, later JavaScript-only corrections can normally be published with:

```bash
npx eas-cli@latest update \
  --channel production \
  --message "Berries update"
```

Native package, entitlement, permission, or notification-sound changes still require a new build.

## What changed

- Compact New Chat discovery toolbar with icon-only phone contacts, QR scanner, and My QR actions.
- Reliable Chats-list loading through a server-side inbox function.
- Red unread badges in the app and on chat rows.
- Existing `request.mp3` sound converted to `request.wav` for native notification packaging.
- The same three-burst vibration pattern used by Ride requests.
- Foreground, background, and closed-app message push handling.
- Profile picture/name area opens the other person's profile.
- Realtime subscription rebuilt so all callbacks are registered before `subscribe()`.
- Stream icon changed to a neutral outlined triangle.
- View Post safely loads and places the new post first instead of using a crashing list scroll.
- Calls display Connected when the remote participant joins.
- Video camera switching restarts the camera track with front/back facing mode.

## Call recording

Call recording is not included as a decorative client button. Reliable recording requires LiveKit Egress, recording storage, retention rules, and clear participant consent. It should be installed as a separate server-side feature after those choices are configured.
