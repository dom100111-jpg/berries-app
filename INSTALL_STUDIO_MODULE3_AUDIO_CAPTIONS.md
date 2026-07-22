# Berries Studio — Module 3 Installation

This patch installs **Studio Module 3 only** on top of the clean Module 2 project.

It adds:

- Independent audio tracks with start time, trim, speed, volume, mute, loop and fades
- Imported music and sound effects
- Original built-in music and sound effects
- Voice recording
- Audio extraction from the selected video clip
- Text-to-speech voice tracks
- Automatic timed captions
- Caption translation
- Caption presets, font family, size, weight, colors, background, outline, alignment, position and uppercase styling

No Private Teacher files and no existing Chat conversation files are included in this patch.

## 1. Copy the patch files

Extract the patch ZIP into the root of the existing Module 2 project and preserve all folders.

The patch contains only modified and new files. It does not contain `node_modules`, build folders, user secrets or the complete application.

## 2. Packages

Module 3 uses packages that are already present in the supplied Module 2 `package.json` and lockfile. No package file changes are required.

From the project root, restore the existing dependencies:

```bash
npm ci --legacy-peer-deps
```

If this project has already been installed successfully, no additional package command is required.

See `STUDIO_MODULE3_PACKAGES.md` for the exact package list.

## 3. Apply the SQL migration

Run:

```text
supabase/migrations/20260801000100_berries_studio_module3_audio_captions.sql
```

You can apply it with the Supabase CLI:

```bash
supabase db push
```

Or paste that migration into the Supabase SQL Editor and run it once.

The migration:

- Creates `public.berries_studio_audio_jobs`
- Adds owner-only row-level security policies
- Adds supported audio MIME types to the existing `berries-studio-assets` bucket

## 4. Configure the Studio audio AI function

Set the required server-side secret:

```bash
supabase secrets set OPENAI_API_KEY="YOUR_OPENAI_API_KEY"
```

Optional model overrides:

```bash
supabase secrets set \
  OPENAI_TRANSCRIPTION_MODEL="whisper-1" \
  OPENAI_TRANSLATION_MODEL="gpt-5-mini" \
  OPENAI_TTS_MODEL="gpt-4o-mini-tts"
```

Do not place the OpenAI API key in the Expo application, `.env` values exposed to the client, or source code.

## 5. Deploy the Edge Function

Deploy:

```bash
supabase functions deploy studio-audio-ai
```

The function requires an authenticated Studio user and verifies that the requested Studio project and source media belong to that user.

## 6. Rebuild the native app

`app.json` includes the Studio microphone permission text. A fresh native development/TestFlight build is required for the permission change to be embedded.

For local native testing:

```bash
npx expo start -c
npx expo run:ios
```

For EAS/TestFlight:

```bash
eas build --platform ios
```

Build Android separately when required:

```bash
eas build --platform android
```

## 7. Module 3 verification checklist

Open a video Studio project and verify:

1. **Audio → Music file** imports an audio file at the current playhead.
2. **Audio → Sound file** imports a sound effect.
3. A built-in music or sound-effect chip uploads and creates a track.
4. **Record voice** requests microphone access, records, uploads and creates a voiceover track.
5. **Extract clip** creates an independent extracted track and mutes the original selected clip to avoid doubled audio.
6. Text-to-speech creates a playable voice track.
7. Track start, trim, speed, volume, mute, loop and fade controls save after reopening the project.
8. **Captions → Generate captions** creates timed cues from spoken clip audio.
9. Caption translation creates a separate translated track without overwriting the source captions.
10. Caption preset, font, size, color, background, outline, alignment, position and uppercase settings appear in preview and persist.
11. Reopen an older Module 2 project and confirm it loads with empty audio/caption lanes without migration errors.
12. Confirm Private Teacher and normal Chat screens behave exactly as before.

## Notes

- Automatic captions process each timeline clip and preserve its trim, playback rate and timeline offset.
- The Edge Function rejects non-Studio media and source paths outside the authenticated user's Studio folder.
- Automatic transcription rejects a single source file above approximately 24 MB; trim or split long clips before caption generation.
- Built-in WAV files in `assets/studio-audio/` are original local assets included with this patch.
