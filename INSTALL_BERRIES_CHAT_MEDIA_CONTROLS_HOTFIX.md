# Berries Chat media controls hotfix

This hotfix changes only Chat call sound separation, audio routing, camera switching, and the incoming-call notification function.

## Files changed

Copy these files into the matching paths in the project:

- `src/BerriesChat/ChatCallAudioRoute.ts` — new
- `src/BerriesChat/ChatCallRoom.tsx`
- `src/BerriesChat/ChatIncomingCallScreen.tsx`
- `src/BerriesChat/ChatCallProvider.tsx`
- `supabase/functions/chat-call-notify/index.ts`

## Packages

No new packages are required.

## SQL

No SQL migration is required.

## Deploy the updated notification function

From the project root:

```bash
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest functions deploy chat-call-notify
```

## Install and build

```bash
npm install --legacy-peer-deps
npx expo prebuild --clean

eas build --platform ios --profile production
```

Increase the iOS build number before creating the TestFlight build.

## Sound ownership

- Caller only: `assets/sounds/berries-ringback.wav`
- Receiver only: `assets/sounds/berries-incoming.wav`

No additional sound file was added.

## Required two-phone test

1. Call while the receiving app is closed/offline: caller shows `Calling…` and no receiver acknowledgement is assumed.
2. Open the receiving app and let the incoming screen load: caller changes to `Ringing…` and hears ringback; receiver hears only the incoming ringtone.
3. Answer: both pre-call sounds stop.
4. During a voice call, switch speaker on and off and confirm loudspeaker/earpiece routing.
5. During a video call, press camera flip repeatedly and confirm front/back switching. Front preview is mirrored; back preview is not.
