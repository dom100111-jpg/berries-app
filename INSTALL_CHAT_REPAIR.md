# Berries Chat repair — installation

This patch changes only Berries Chat. Private Teacher, Stream and unrelated
services are not modified.

## 1. Paste the files

Extract the patch ZIP. Copy these items into the root of your existing
`berries-work` project:

- `app`
- `src`
- `supabase`
- `eas.json`

Choose **Merge** for folders and **Replace** for matching files.

No new npm package is required.

## 2. Run the complete Chat SQL

In Supabase Dashboard → SQL Editor, run the whole file:

`supabase/migrations/20260729000100_berries_chat_complete_repair.sql`

This is the replacement for the small one-column fixes. It adds all fields used
by text messages, photos, videos, documents, voice notes, replies, forwarded
messages, editing, typing, presence, profile lookup and realtime updates.

## 3. Deploy message notifications

From the project root:

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
npx supabase functions deploy chat-message-notify
```

No new secret is required. The function uses the standard Supabase URL,
anonymous key and service-role key that are supplied to Edge Functions.

The existing `chat-call-token` and `chat-call-notify` functions should remain
deployed.

## 4. Validate locally

```bash
npm install --legacy-peer-deps
npx expo export --platform ios
```

Do not start a build until the local iOS export succeeds.

## 5. Install this code on TestFlight

The uploaded `eas.json` did not assign a channel to the production build. This
patch adds `"channel": "production"`. The channel is embedded in the native
build, so make one new TestFlight build now:

```bash
npx eas-cli@latest build \
  --platform ios \
  --profile production \
  --clear-cache \
  --auto-submit
```

After this new build is installed, later JavaScript-only fixes that do not add a
native package or change `app.json` can be sent without another App Store build:

```bash
npx eas-cli@latest update \
  --channel production \
  --message "Berries Chat update"
```

The app downloads compatible updates and applies them after reopening.

## 6. Test with two real accounts

1. Open the same conversation on both phones.
2. Verify the real name, avatar and email fallback.
3. Type on one phone and confirm `typing…` appears on the other.
4. Send text, photo, short video, document and voice note.
5. Put the receiver app in the background and send another message.
6. Tap the push notification and confirm it opens the conversation.
7. Swipe a message sideways to reply.
8. Long-press messages and test Copy, Reply and Forward.
9. Long-press your own text message and test Edit.
10. Test audio and video call buttons.
11. Confirm the composer stays above the iPhone home indicator.
