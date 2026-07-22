# Berries Studio Functional Upgrade

This patch is based on `berries-work(13).zip`.

## What to copy

Copy the included `app` and `src` folders into the root of your existing
`berries-work` project. Choose **Merge** for folders and **Replace** for
matching files.

## Packages

No new npm package is required. Run:

```bash
npm install --legacy-peer-deps
```

## Supabase

No SQL migration and no Edge Function deployment are required for this patch.
It uses the existing:

- `berries_studio_projects`
- `berries_stream_posts`
- `berries_stream_media`
- `berries-studio-assets` Storage bucket
- `berries-stream-media` Storage bucket

## Validate

```bash
npx expo export --platform ios
```

## Deliver to the current TestFlight build

This patch changes JavaScript/TypeScript only. The supplied project is already
configured with Expo Updates, runtime policy `appVersion`, version `1.0.1`, and
the `production` update channel.

When the installed TestFlight build is version `1.0.1` and was built with the
production channel, publish an over-the-air update:

```bash
npx eas-cli@latest update   --channel production   --message "Berries Studio functional editor and Stream post fix"
```

Close and reopen Berries after the update is published.

If the installed build uses another app version/runtime or was built before the
production channel was configured, create a new TestFlight build instead:

```bash
npx eas-cli@latest build   --platform ios   --profile production   --clear-cache   --auto-submit
```

## Important scope

This patch fixes the crashes and replaces the previous placeholder editing
screen with a real functional local editor for the capabilities supported by
the packages already installed in Berries.

It includes real templates, stable image/video project creation, replace media,
rotate, flip, resize, movable/resizable crop frame, movable text, text styles,
video trim, speed, mute, saving, posting, and a dedicated post viewer.

Online commercial-song search, licensed music delivery, multi-track audio
mixing, automatic captions, background removal, AI avatars, generative video,
retouching, object removal, and flattened video rendering require separate
media/AI services. They are intentionally not shown as fake working buttons in
this patch.
