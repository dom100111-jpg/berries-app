# Berries Studio Module 5 — Packages

## Mobile app

No new mobile package is required. Module 5 uses packages already present in the supplied project:

- `expo-file-system`
- `expo-media-library`
- `expo-sharing`
- `expo-av`
- `expo-image-picker`
- `@react-native-async-storage/async-storage`
- `@livekit/react-native`
- `livekit-client`
- `@supabase/supabase-js`

Restore the existing app dependencies with:

```bash
npm install --legacy-peer-deps
```

## Render worker

The worker has an isolated package manifest in `studio-render-worker/package.json`:

- `express`
- `@supabase/supabase-js`

FFmpeg and DejaVu fonts are installed by `studio-render-worker/Dockerfile`; they are not npm packages and are not installed in the Expo app.

Build the worker with Docker:

```bash
docker build -t berries-studio-render-worker ./studio-render-worker
```
