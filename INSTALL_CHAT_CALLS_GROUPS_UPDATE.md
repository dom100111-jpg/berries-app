# Berries Chat — Calls, Navigation, Unsend and Communities Update

This patch is based on the project supplied as `berries-work 11.zip`.
It changes only Berries Chat/calling files, the related Supabase migration,
and the two call Edge Functions.

## Included

- Outgoing ringback tone while a call is waiting for an answer.
- The conversation back button returns directly to the Chats list.
- Missed-call database history, conversation entries and push notifications.
- Text chat panel during an active audio or video call without disconnecting.
- Camera flip fallback for front/back cameras.
- Visible participant invitation during an active call.
- Multi-person audio/video calls and a basic multi-video grid.
- Long-press message menu with Copy, Edit, Unsend for me and Unsend for everyone.
- Unsend for everyone removes the row completely; it does not leave a deleted-message marker.
- Communities/group chats with owners, administrators and members.
- Group creation, participant management and group calls.

## Deliberately excluded

Hidden listeners, secret conversation access, silent call monitoring and invisible
participants are not included. Every participant added to a conversation or call is
visible to the others.

Call recording is not included. Reliable recording requires LiveKit Egress, storage,
retention settings and clear consent from every participant.

## 1. Paste the files

Copy the folders from this patch into the root of your existing `berries-work`
project. Choose **Merge** for folders and **Replace** for matching files.

## 2. Run the SQL

Run this complete file in Supabase SQL Editor:

`supabase/migrations/20260731000100_berries_chat_calls_groups_navigation.sql`

The migration is additive. It creates message-hide records, group roles, group RPCs,
call participants, multi-person calling RPCs, missed-call logging and Realtime access.

## 3. Redeploy the call functions

From the project root:

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
npx supabase functions deploy chat-call-token
npx supabase functions deploy chat-call-notify
```

The existing LiveKit secrets remain required:

- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

## 4. Validate locally

```bash
npm install --legacy-peer-deps
npx expo export --platform ios
```

## 5. Deliver to the current TestFlight build

No native package or native configuration was added. The current build already
contains Expo AV, LiveKit, notifications and Expo Updates. When that build is on the
production channel and has the same runtime version, publish this as an OTA update:

```bash
npx eas-cli@latest update \
  --channel production \
  --message "Chat ringback, missed calls, in-call chat, unsend and communities"
```

Create a new TestFlight build instead when the installed binary is not attached to
the production update channel or its runtime version differs.
