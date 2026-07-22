# Berries Studio + Chat Layout Functional Repair

This patch is designed for the project version supplied as `berries-work(14).zip`.

## What this patch repairs

### Chat navigation
- Restores a clean five-tab bottom navigation:
  - Home
  - Chats
  - Create (+)
  - Settings
  - Profile
- Removes the TikTok-like Stream button from the Chats header.
- The centre `+` opens Berries actions for Stream, Create Post, Studio and Live.
- The same navigation is available when Chat is opened through the older company-stack route.

### Studio database-number error
- Image/video width, height and duration are rounded before database writes.
- Repairs errors such as:
  `invalid input syntax for type integer: "239232.54875283447"`

### Studio editor
- Removes the duplicated left and bottom toolbars.
- Left rail now contains only:
  - Replace Media
  - Templates
  - Elements
- Bottom toolbar contains editing modes.
- Adds a real free crop frame:
  - Drag the entire crop frame.
  - Resize from all four corners.
  - Resize from all four edges.
  - Use 1:1, 4:5, 9:16 or 16:9 as starting presets.
  - The frame remains freely adjustable after selecting a preset.
- Adds horizontal and vertical flip.
- Adds 720p, 1080p and 1440p resizing.
- Adds functional canvas layout:
  - Original
  - 1:1
  - 4:5
  - 9:16
  - 16:9
  - Fit
  - Fill
  - Black/white canvas
- Adds movable and resizable outline elements:
  - Rectangle
  - Circle
  - Line
- Elements can be selected, resized, recoloured, thickened and deleted.
- Layers now list the media, text and added elements.
- Text remains movable and supports size, font style, alignment, colour and background.
- Keeps working photo rotation, undo/redo, replacement, video trim, speed and mute.

### Templates
- Expands the template catalogue to 21 templates.
- Templates are searchable and categorised.
- Templates apply real aspect ratios, canvas behaviour, text layouts, elements and video speed settings.
- Users replace template media with their own photo or video.

### Stream stability
- `View Post` returns safely to Stream and prioritises the new post.
- Adds a rendering error boundary so one malformed post cannot crash the full Stream.
- Missing or invalid media displays a controlled error card instead of a black-screen crash.
- Stream respects Studio canvas fit/fill, background, text and element layers.

## Installation

1. Extract this patch ZIP.
2. Copy the included `app` and `src` folders into the root of the current `berries-work` project.
3. Choose **Merge** for folders.
4. Choose **Replace** for matching files.
5. Do not delete other project files.

No SQL migration is required.
No Supabase Edge Function is required.
No new npm package is required.

## Validate locally

Run from the project root:

```bash
npm install --legacy-peer-deps
npx expo export --platform ios
```

Only publish the update after the export succeeds.

## Publish without rebuilding

This patch contains JavaScript/TypeScript route and UI changes only. If the installed TestFlight build is already connected to the `production` EAS Update channel and uses the same runtime version, run:

```bash
npx eas-cli@latest update \
  --channel production \
  --message "Studio free crop, templates, Stream stability and Chat tabs"
```

Close Berries completely and reopen it after the update is published.

Create a new TestFlight build only when the installed binary does not use the production update channel/runtime or when EAS reports an incompatible runtime.

## Important scope

This patch implements functions supported by the current project packages. It does not pretend to provide licensed commercial music search, generative video, AI avatars, automatic background removal, automatic captions or a full multi-track rendering engine. Those require additional licensed media, AI and rendering services.
