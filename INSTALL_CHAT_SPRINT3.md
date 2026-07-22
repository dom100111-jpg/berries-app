# Berries Chat Sprint 3 — Audio and Video Calls

This patch installs Chat Sprint 3 on top of Chat Sprints 1 and 2. It does not modify Private Teacher.

## What is included

- Audio-call and video-call buttons inside every direct conversation
- LiveKit one-to-one calling
- Full incoming-call screen while Berries is open
- Background/closed-app Expo push notification for incoming calls
- Accept, decline, cancel, missed and ended call states
- Automatic 45-second no-answer timeout
- Microphone mute/unmute
- Speaker/earpiece switching
- Camera on/off
- Front/back camera switching
- Call history with incoming, outgoing, missed and declined calls
- Call duration
- Realtime call status on both devices

## Paste the files

Copy the included `app`, `src`, and `supabase` folders into the root of your existing `berries-work` project.

Choose **Merge** for folders and **Replace** for matching files.

## Database

Run this complete file in Supabase SQL Editor:

```text
supabase/migrations/20260726000100_berries_chat_sprint3_audio_video_calls.sql
```

The SQL creates the call records, statuses, call history, push-token table, RLS policies, RPC functions and Realtime publication.

## Deploy the two Supabase Edge Functions

From the project root:

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
npx supabase functions deploy chat-call-token
npx supabase functions deploy chat-call-notify
```

`chat-call-token` uses the same LiveKit secrets already used by Private Teacher. Because classroom video is already working, these secrets should already exist:

- `LIVEKIT_URL`
- `LIVEKIT_API_KEY`
- `LIVEKIT_API_SECRET`

No OpenAI key is used by Chat Sprint 3.

## Install and rebuild

No new npm dependency was added. `expo-notifications`, LiveKit and WebRTC are already present in the project.

Run:

```bash
npm install --legacy-peer-deps
npx expo start --clear
```

The patch adds the `expo-notifications` native plugin to `app.json`, so create a new native build before testing background incoming-call notifications:

```bash
npx eas-cli@latest build \
  --platform ios \
  --profile production \
  --auto-submit
```

For local native development, use a development build rather than Expo Go because LiveKit/WebRTC is native.

## First push-notification test

Open the newly built Berries app and sign in on both test devices at least once. This registers each device's Expo push token. Then start a call from one account to the other.

- When the receiving app is open, the incoming-call screen opens through Supabase Realtime.
- When it is in the background or closed, the receiver gets an incoming-call notification. Tapping it opens the incoming-call screen.

This patch provides the Berries in-app incoming call screen. It does not add Apple's native CallKit lock-screen interface or Android ConnectionService.
