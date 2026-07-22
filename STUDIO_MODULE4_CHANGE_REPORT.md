# Berries Studio Module 4 — Change Report

## Implemented

- Added a compact black-and-white AI Edit tab to the existing photo editor.
- Added authenticated text-to-image generation.
- Added transparent-background subject isolation.
- Added prompt-based object removal and natural scene reconstruction.
- Added background replacement and scene expansion.
- Added reference-photo avatars, restyling and natural retouching.
- Added output size, quality and result-placement controls.
- AI results reuse the existing Studio image-layer system, including movement, resize, rotation, ordering, visibility, locking, duplication, deletion, undo/redo, autosave, export and Stream posting.
- Added iPhone/HEIC-safe source normalization to PNG before server processing.
- Added an owner-scoped AI job table and authenticated Edge Function.

## Existing files changed

Only:

- `src/BerriesChat/StudioPhotoEditorScreen.tsx`
- `supabase/config.toml`

## Safety boundary

- No `src/BerriesClassroom` or Private Teacher file was changed.
- No ordinary Chat conversation, call, group or contact file was changed.
- No Module 2 video timeline file was changed.
- No Module 3 audio/caption file was changed.
- No npm dependency or native permission was added.
