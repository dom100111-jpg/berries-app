# Berries Chat — Sprint 4 Installation

This patch adds the new standalone **Berries Stream** inside Chat. It does not use or modify the older Berries Services feed, and it does not touch Private Teacher.

## 1. Paste the patch

1. Extract `berries-chat-sprint-4-stream-modified-files-only.zip`.
2. Copy the included `app`, `src`, and `supabase` folders plus `app.json`.
3. Paste them into the root of your existing `berries-work` project.
4. Choose **Merge** for folders and **Replace** for matching files.

## 2. Run the Sprint 4 SQL

Open Supabase Dashboard → SQL Editor and run the complete file:

```text
supabase/migrations/20260727000100_berries_chat_sprint4_stream.sql
```

The migration creates:

- Stream posts and post media
- Likes, comments, follows, saves, and shares
- Post reports, blocks, and “Not interested” records
- Row-level security policies
- Realtime publication entries
- The public `berries-stream-media` Storage bucket
- Automatic post counters

Run the whole file once. Do not copy only part of it.

## 3. Packages

No new npm package is required. Sprint 4 uses packages already installed in the project:

- `expo-image-picker`
- `expo-video`
- `expo-video-thumbnails`
- `expo-file-system/legacy`
- `base64-arraybuffer`

The established Berries media pipeline remains:

```text
Local file → FileSystem legacy Base64 → ArrayBuffer → Supabase Storage
```

## 4. Restart the app

```bash
npx expo start --clear
```

`app.json` contains clearer camera and microphone permission text for Stream recording. Create a new native/TestFlight build before release so those permission descriptions are included in the installed app:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

## 5. Where Stream appears

Open the normal Berries **Chat** tab. A black Stream button now appears beside Calls and New Chat. It opens the new vertical Berries Stream.

## Sprint 4 features

- Full-screen vertical photo/video feed
- For You and Following feeds
- Automatic video playback for the visible post
- Sound mute/unmute and tap-to-pause
- Multi-photo/video post paging
- Direct photo/video recording and gallery upload
- Up to 10 media items per post
- Public or followers-only visibility
- Comments on/off setting
- Likes, comments, saves, shares, and follows
- Creator profiles and post grids
- “Not interested,” reporting, blocking, and own-post deletion
- Realtime post and counter refresh
- Direct posting without downloading media to another app

## Not included yet

Sprint 4 creates and publishes normal photos/videos. The full Canva/CapCut-style Berries Studio, AI editing, drafts/render projects, and livestreaming belong to Chat Sprint 5.
