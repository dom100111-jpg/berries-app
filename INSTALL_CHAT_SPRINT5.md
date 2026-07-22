# Berries Chat Sprint 5 — Create Studio + Live

This patch is for the project that already contains Chat Sprints 1–4.
It does not change Private Teacher.

## 1. Paste the patch

Copy the `app`, `src`, and `supabase` folders from this patch into the root of your `berries-work` project.
Choose **Merge** for folders and **Replace** for matching files.

## 2. Run the SQL

Open Supabase Dashboard → SQL Editor and run the complete file:

`supabase/migrations/20260728000100_berries_chat_sprint5_studio_live.sql`

The migration creates:

- `berries_studio_projects`
- `berries_live_streams`
- `berries_live_comments`
- `berries_live_reactions`
- `berries_live_viewers`
- the `berries-studio-assets` Storage bucket
- Studio/live RLS policies and realtime configuration
- `edit_manifest` and `studio_project_id` fields on `berries_stream_media`

## 3. Deploy the Live token function

The LiveKit secrets used by Chat calls are reused by Berries Live.

```bash
npx supabase login
npx supabase link --project-ref izypoumijotguixznldf
npx supabase functions deploy stream-live-token
```

Only when the LiveKit secrets were not already configured for Chat calls, set them first:

```bash
npx supabase secrets set LIVEKIT_URL="YOUR_LIVEKIT_URL"
npx supabase secrets set LIVEKIT_API_KEY="YOUR_LIVEKIT_API_KEY"
npx supabase secrets set LIVEKIT_API_SECRET="YOUR_LIVEKIT_API_SECRET"
```

## 4. Restart Expo

```bash
npm install --legacy-peer-deps
npx expo start --clear
```

No new npm package or Expo config plugin is required by this patch. Camera, microphone, media picker, video, image manipulation, LiveKit, FileSystem Legacy, Base64, and ArrayBuffer support were already installed.

## 5. Build for device testing

Use a new iOS/TestFlight build for final camera, microphone, LiveKit, and long-video testing:

```bash
npx eas-cli@latest build --platform ios --profile production --auto-submit
```

## What is functional in this patch

- Studio cloud projects and drafts
- Camera/gallery photo and video projects
- Photo rotate, flip, square/portrait/story crop, 1080 resize, undo, and redo
- Text overlays with position and size
- Video trim start/end, playback speed, mute, and text overlays
- Direct posting to Berries Stream without exporting to another app
- Photo edits are rendered into a new uploaded image
- Video edits are stored non-destructively and applied by the Berries Stream player
- Quick Post remains available for multi-photo/multi-video posts
- Host/viewer LiveKit broadcasting
- Public or followers-only live streams
- Live comments, reactions, viewer count, host camera/microphone controls, and ending a broadcast

## Important current boundary

This patch does not pretend to contain every Canva or CapCut feature. The following require a dedicated media-rendering/AI backend and are not included yet: multi-track flattened video export, transitions, music mixing, generated captions, background removal, avatars, AI video generation, object removal, Canva account synchronization, and LiveKit Egress replay recording.

The buttons for those features were deliberately not added as placeholders. The included tools perform real work.
