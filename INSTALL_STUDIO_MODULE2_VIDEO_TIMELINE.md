# Berries Studio Module 2 — Multi-Clip Video Timeline

This patch installs only Studio Module 2. It builds on the already-installed Module 1 photo editor and does not replace or change Private Teacher.

## Paste the files

1. Extract `berries-studio-module-2-multi-clip-video-timeline-modified-files-only.zip`.
2. Copy the included `src` folder.
3. Paste it into the root of the existing `berries-work` project, beside the project's current `src` folder.
4. Choose **Merge** for folders and **Replace** for matching files.

## Packages

No new npm package is required. Module 2 uses packages already present in the project:

- `expo-video`
- `expo-image-picker`
- `expo-video-thumbnails`
- `expo-file-system/legacy`
- Supabase Storage

Run the normal dependency check after pasting:

```bash
npm install --legacy-peer-deps
npx expo start --clear
```

## SQL and Edge Functions

No new SQL migration or Edge Function is required. Additional clips are stored in the existing public `berries-studio-assets` bucket, inside the signed-in user's folder. Timeline data is stored in the existing `berries_studio_projects.edit_manifest` JSON column.

## What Module 2 adds

- Create a video project from one clip or select up to 20 clips at the beginning.
- Add more clips from the editor.
- Real sequential timeline playback.
- Timeline thumbnails with clip duration and active playhead progress.
- Select, duplicate, delete and move clips left or right.
- Split a clip exactly at the current video playhead.
- Free trim with draggable start and end handles.
- Per-clip playback speed from 0.5× through 3×.
- Per-clip mute and volume controls.
- Per-clip rotate, horizontal flip, vertical flip, Fit and Fill.
- Per-clip live filters: Original, Vivid, Warm, Cool, Mono, Fade and Cinematic.
- Live brightness, contrast and saturation adjustments.
- Functional transitions between clips: Fade, Dissolve, Slide Left and Slide Right.
- Transition duration controls.
- Timed text layers with independent start/end times, position, colour, size and weight.
- Canvas aspect ratios and background colours.
- Whole-timeline undo and redo.
- Automatic cloud draft saving and manual Save.
- Direct Stream publishing without leaving Berries.
- Stream playback reads the timeline manifest and plays every clip, transition, filter, transform and timed text layer in order.

## Rendering boundary

Module 2 is a real non-destructive timeline editor. It does not yet flatten all clips into one exported MP4 file. The published Berries Stream post plays the saved timeline directly. Final single-file rendering, resolution, frame rate, bitrate and device export belong to Studio Module 5.

## Native build

Module 2 adds no native dependency, so a new development build is not required only for this patch. A new TestFlight/App Store build is still required when you are ready to test the complete updated application.
