# Berries Chat Engine Production Lock

## 1. Install
Copy the patch contents into the project root, preserving all paths. The complete project ZIP already contains the files.

## 2. Apply SQL
```bash
cd /path/to/berries-work-chat-engine-locked
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
```

The migration adds live activity state, private per-user contact aliases, and extra Chat preferences. It does not replace call or camera tables.

## 3. Redeploy the existing call notification function
```bash
npx supabase@latest functions deploy chat-call-notify
```

## 4. Packages
No new npm packages are required.

## 5. New build
A new iOS/TestFlight build is required because three call-state WAV assets were added to the application bundle.

```bash
npm install
npx expo prebuild --clean
# increase ios.buildNumber in app.json/eas configuration
eas build --platform ios --profile production
```

## 6. Test on two physical phones
- Caller hears normal ringback only after receiver acknowledgement.
- Receiver gets incoming ringtone and repeated haptic alert.
- Answering stops both alerts and keeps the already-working voice route.
- Connected, unavailable/declined, and ended tones play once.
- Online, last seen, typing, and recording states update between phones.
- In-call Chat shows cached messages immediately and refreshes silently.
- Contact profile opens from avatar/name and local rename affects only the owner.
- Emoji button inserts an emoji.
- iCloud/Photos video error 3164 falls back to the iOS file picker.
