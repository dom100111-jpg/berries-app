# Berries Studio Module 5 — Installation and Deployment

This delivery installs the final Studio video-render/export module and the requested public Chat repairs.

## Included work

### Studio Module 5
- One final MP4 rendered from the complete multi-clip timeline
- 480p, 720p and 1080p output
- 24, 30 and 60 fps options
- Adjustable video bitrate
- H.264 video and AAC audio
- Clip trim, speed, rotation, crop/fit, filters and transitions
- Module 3 music, sound effects, recording, extracted audio and TTS in the final mix
- Caption/text burn-in with styling
- Audio normalization
- Realtime render progress, cancellation and error reporting
- Save final MP4 to the device
- Share final MP4
- Publish the rendered MP4 to Berries Stream

### Chat and call repairs
- Chat Home now opens Berries Stream, not Berries Services
- Chat Settings and Chat Profile are separate from company settings/profile
- Separate Chat name, bio, avatar, privacy, theme and font preferences
- Public/contacts/private Chat identity visibility
- Quick Post, Studio and Live use separate routes
- Safe back-navigation fallbacks throughout Chat, Stream and Studio
- Safer media-picker and camera entry points
- Continuous caller ringback until answer/decline/timeout
- Continuous incoming ringtone
- Name at the top of the call screen
- `In call` replaces the stuck `Connected` label
- Draggable remote avatar during audio calls
- Minimal call screen with a plain `+` control and no shaded icon circles
- Both participants can open in-call chat
- Every accepted participant can invite another visible participant
- Contacts load from both current and legacy Chat contact tables

## 1. Copy the patch

The full `berries-work-module5-clean.zip` already has Module 5 installed. Use this step only when applying the patch ZIP to another Module 4 project.

From the folder containing the extracted patch and your project:

```bash
rsync -a Berries-Studio-Module5-Export-Chat-Repairs-Patch/ /path/to/your/berries-project/
```

Do not copy `.env` files or secrets into the app.

## 2. App packages

Module 5 does not add a new mobile-app package. The project already contains the required Expo packages.

From the project root, restore the existing dependencies:

```bash
npm install --legacy-peer-deps
```

The render worker has its own isolated `package.json` and Docker image. Do not install FFmpeg packages into the Expo app.

## 3. Link Supabase

```bash
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
```

## 4. Apply the SQL migration

```bash
npx supabase@latest db push
```

The migration is:

```text
supabase/migrations/20260803000100_berries_studio_module5_export_chat_repairs.sql
```

It creates:
- `berries_studio_render_jobs`
- Render-job RLS and realtime support
- `berries_chat_preferences`
- Chat-only identity/privacy settings
- Public Chat identity RPC
- Updated call participant invitation RPC

## 5. Create one shared render-worker secret

On macOS or Linux:

```bash
openssl rand -hex 32
```

Copy the generated value. Use the exact same value for:
- `STUDIO_RENDER_WORKER_SECRET` on the render worker
- `STUDIO_RENDER_WORKER_SECRET` in Supabase Edge Function secrets

Never put this secret in the Expo app or commit it to Git.

## 6. Deploy the included render worker

The worker is in:

```text
studio-render-worker/
```

It is a standalone Docker service containing Node.js and FFmpeg. Deploy this folder to a persistent Docker/container host such as a managed container service or your own server.

Required worker environment variables:

```text
SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
STUDIO_RENDER_WORKER_SECRET=THE_SECRET_CREATED_ABOVE
STUDIO_RENDER_BUCKET=berries-studio-assets
PORT=8080
```

Optional:

```text
FFMPEG_PRESET=medium
```

The Supabase service-role key must exist only in the worker's protected server environment. Never place it in the mobile app.

### Local Docker verification

From the project root:

```bash
docker build -t berries-studio-render-worker ./studio-render-worker

docker run --rm -p 8080:8080 \
  -e SUPABASE_URL="https://YOUR_PROJECT_REF.supabase.co" \
  -e SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
  -e STUDIO_RENDER_WORKER_SECRET="YOUR_SHARED_SECRET" \
  -e STUDIO_RENDER_BUCKET="berries-studio-assets" \
  berries-studio-render-worker
```

Verify the worker:

```bash
curl http://localhost:8080/health
```

Expected response:

```json
{"ok":true}
```

For production, the worker URL must be an HTTPS address reachable by Supabase, for example:

```text
https://your-render-worker.example.com
```

## 7. Set Edge Function secrets

Replace the values below:

```bash
npx supabase@latest secrets set \
  STUDIO_RENDER_WORKER_URL="https://your-render-worker.example.com" \
  STUDIO_RENDER_WORKER_SECRET="YOUR_SHARED_SECRET"
```

Supabase automatically supplies `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` to its Edge Function environment.

## 8. Deploy the Edge Function

```bash
npx supabase@latest functions deploy studio-video-render
```

Confirm that this function appears in:

```text
Supabase Dashboard → Edge Functions → studio-video-render
```

## 9. Start or rebuild the app

No new native mobile dependency was introduced. For normal development:

```bash
npx expo start -c
```

Use your existing development build/TestFlight build because LiveKit and the existing Expo native packages must already be present.

## 10. Test Module 5

1. Open Chat → Create → Studio.
2. Create or open a video project.
3. Add multiple clips.
4. Add music, SFX, recording or TTS.
5. Add captions and caption styling.
6. Open **Export**.
7. Select resolution, fps and bitrate.
8. Press **Render MP4**.
9. Confirm progress moves from queued to completed.
10. Save and share the MP4.
11. Publish it and confirm Stream plays the final rendered MP4.

## 11. Test the requested Chat repairs

1. Open the Home tab and confirm the Stream feed appears.
2. Confirm Quick Post, Studio and Live open different screens.
3. Open Chat Settings and confirm no company settings are shown.
4. Save a separate Chat name/avatar and test visibility with a second account.
5. Start a call and confirm ringback repeats until answer.
6. Confirm the recipient hears a repeating ringtone.
7. Confirm the name is at the top and the status becomes **In call**.
8. Drag the remote avatar during an audio call.
9. Press the plain `+` and test chat, add participant, mic, speaker and hangup.
10. Test in-call chat from both phones.
11. Invite another contact from either accepted participant's phone.
12. Test Back from Chat, Stream, Studio, Live, comments, profiles and media screens.
13. Add a photo and a video from both the Stream composer and Studio.

## Troubleshooting

### Render says the worker is not configured
Set both Edge Function secrets and redeploy `studio-video-render`.

### Render remains queued or dispatching
Open the worker logs and verify `/health`, the shared secret, the service-role key and outbound access to Supabase Storage.

### Render fails while downloading media
Confirm the `berries-studio-assets` bucket exists and the project media URLs are valid.

### SQL says an object already exists
Use `npx supabase db push` so Supabase records the migration. Do not repeatedly paste only parts of the migration into SQL Editor.

### Calls work but no ringtone is heard
Test with the physical-device media volume enabled. The app is configured to play in iOS silent mode, but device audio focus and Bluetooth routing can still affect output.
