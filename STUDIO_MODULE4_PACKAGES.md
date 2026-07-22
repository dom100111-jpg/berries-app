# Berries Studio Module 4 — Packages

## New npm packages

None.

## Existing packages used

```text
@supabase/supabase-js
expo-file-system
expo-image-manipulator
lucide-react-native
react
react-native
```

## Dependency command

From the complete Berries project root:

```bash
npm ci --legacy-peer-deps
```

Module 4 does not modify `package.json`, `package-lock.json` or `app.json`.

## Server dependency

The Supabase Edge Function calls the OpenAI Image API directly with `fetch`. No OpenAI SDK package is bundled into the Expo application or Edge Function.
