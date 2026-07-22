# Berries Studio Module 4 — Test Checklist

## Installation

- [ ] Run `20260802000100_berries_studio_module4_ai_images.sql`.
- [ ] Confirm `OPENAI_API_KEY` exists in Supabase Edge Function secrets.
- [ ] Deploy `studio-image-ai`.
- [ ] Start Expo with a cleared Metro cache.

## AI Edit source and security

- [ ] Open an image Studio project.
- [ ] Select the main photo and open AI Edit.
- [ ] Select an overlay photo and confirm the source label changes to Selected photo layer.
- [ ] Confirm a signed-out user cannot run an AI image action.
- [ ] Confirm source images are saved under the authenticated user's project folder.

## Tools

- [ ] Remove BG returns a transparent PNG.
- [ ] AI Remove accepts an object/person description.
- [ ] New BG accepts a background prompt.
- [ ] AI Expand works in Square, Portrait and Landscape.
- [ ] AI Avatar works with every provided style preset.
- [ ] Restyle preserves the main subject.
- [ ] AI Retouch remains natural and recognizable.
- [ ] Generate creates a new image without requiring a selected source.
- [ ] Low, Medium and High quality requests complete.

## Layer workflow

- [ ] Replace selected updates the current image layer.
- [ ] New layer creates a movable independent image layer.
- [ ] Transparent background results default to Show all / contain.
- [ ] Duplicate, reorder, lock, hide and delete work on AI layers.
- [ ] Undo and redo work after AI application.
- [ ] Autosave restores AI layers after reopening the project.
- [ ] Exported PNG includes the AI result.
- [ ] Stream posting includes the AI result.

## Regression

- [ ] Module 1 photo editing works.
- [ ] Module 2 multi-clip video timeline works.
- [ ] Module 3 audio tracks and captions work.
- [ ] Existing Chat conversations work.
- [ ] Private Teacher is unchanged.
