# Berries Studio Module 3 — Packages

## Package changes

**No new npm packages were added.** `package.json` and `package-lock.json` remain unchanged.

Module 3 uses these packages already installed by Module 2:

| Package | Existing version | Module 3 use |
|---|---:|---|
| `expo-audio` | `~1.1.1` | Voice recording and audio-track playback |
| `expo-av` | `~16.0.8` | Imported-audio duration inspection |
| `expo-document-picker` | `~14.0.8` | Music and sound-effect file selection |
| `expo-asset` | `~12.0.13` | Resolving built-in Studio audio assets |
| `expo-file-system` | `~19.0.23` | Existing Studio upload pipeline support |
| `@supabase/supabase-js` | `^2.100.1` | Storage, project persistence and Edge Function calls |

Restore the existing lockfile installation with:

```bash
npm ci --legacy-peer-deps
```

Only use the following repair command if one of the Expo packages is missing from a different copy of the project:

```bash
npx expo install expo-audio expo-av expo-document-picker expo-asset expo-file-system
npm install @supabase/supabase-js
```
