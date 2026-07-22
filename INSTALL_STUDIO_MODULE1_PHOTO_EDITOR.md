# Berries Studio — Module 1: Complete Photo Editor

This patch contains only new or modified files for the Berries Studio photo editor.

## Paste the files

1. Extract this ZIP.
2. Copy `app`, `src`, `package.json`, and `app.json`.
3. Paste them into the root of your existing `berries-work` project.
4. Choose **Merge** for folders and **Replace** for matching files.

Do not paste the documentation files into a source folder.

## Install the two required native packages

Run inside the main `berries-work` folder:

```bash
npx expo install @shopify/react-native-skia expo-media-library
npm install --legacy-peer-deps
```

The first command updates `package-lock.json` to match the versions compatible with the current Expo project.

Then clear Metro:

```bash
npx expo start --clear
```

## Native build requirement

This module adds React Native Skia and Expo Media Library. An already-installed TestFlight build does not contain those native modules. You can continue installing Modules 2–5 first, but create a new EAS/TestFlight build before testing the finished Studio.

## SQL and Edge Functions

No SQL migration or Supabase Edge Function is required for Module 1. It uses the existing:

- `berries_studio_projects`
- `berries_stream_posts`
- `berries_stream_media`
- `berries-studio-assets` storage bucket

## What Module 1 implements

- Real free crop with movable frame and eight edge/corner handles
- Crop presets: Free, 1:1, 4:5, 3:4, 9:16, 16:9
- Main-photo replacement
- Rotate and horizontal/vertical flip
- Brightness, contrast, saturation, exposure, warmth, tint, highlights, shadows, fade, blur, clarity/sharpness and vignette
- Auto Enhance and Retouch presets
- Ten working filters
- Independent adjustments and filters for overlay photos
- Multiple independent text boxes
- Font family, bold, italic, size, colour, background, alignment, spacing, opacity and rotation
- Shapes and stickers
- Multiple image overlays
- Image masks, border colour and border width
- Collage layouts
- Solid and blurred-photo backgrounds
- Canvas ratios
- Simple, Polaroid, film and neon frames
- Layer selection, movement, free resizing, rotation, visibility, locking, duplication, deletion and reordering
- Undo and redo
- Automatic draft saving
- High-resolution flattened PNG rendering
- Save to phone, system Share sheet and direct Stream posting

## Module boundary

AI background removal, object removal, AI avatars and generative image tools are intentionally not fake buttons in Module 1. They are part of Studio Module 4, where the required AI processing service will be connected.
