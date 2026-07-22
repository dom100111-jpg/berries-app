# Berries Chat voice/video repair installation

## 1. Copy the patch

Copy the patch contents into the project root and allow matching files to be replaced.

## 2. Apply the SQL

```bash
cd /path/to/your/berries-project
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
```

This applies:

```text
supabase/migrations/20260806000100_berries_chat_calls_focused_repair.sql
```

## 3. Deploy the updated call-notification function

```bash
npx supabase@latest functions deploy chat-call-notify
```

## 4. Packages

No new npm packages are required.

## 5. Create a new iOS build

A new native build is required because the iOS/Android notification sound bundle in `app.json` changed.

```bash
npm install
eas build --platform ios --profile production
eas submit --platform ios --latest
```

## 6. Two-phone test order

1. Keep both users online and open the conversation on both phones.
2. Caller starts an audio call: caller shows `Calling…` and remains quiet.
3. When the receiver screen starts ringing: caller changes to `Ringing…` and hears ringback; receiver hears the separate incoming ringtone.
4. Receiver answers: both sounds stop before media connects; both screens show the call timer.
5. Drag the other user's avatar during the accepted audio call.
6. Open in-call Chat and verify the composer stays above the iOS home indicator and keyboard.
7. End the call on either phone and confirm both return to the full conversation.
8. Repeat with video: remote video full screen, local video in movable PiP, and tap the screen to hide/show controls.
