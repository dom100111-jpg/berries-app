# Berries Chat Call Routing and Navigation Repair

This repair changes only the Chat voice/video call stack and the existing direct-conversation screen. It does not change Stream, Studio, Private Teacher, Ride, company settings, or service modules.

## Included behavior

- Voice calls start on the iPhone earpiece.
- The speaker button switches between earpiece and loudspeaker.
- Video calls stay on loudspeaker.
- The caller hears `berries-ringback.wav` only after the receiver acknowledges that the incoming-call screen is ringing.
- The receiver hears only `berries-incoming.wav`.
- The call screen does not mount LiveKit while an outgoing call is still ringing, preventing the LiveKit audio session from silencing ringback.
- Front/back camera switching recreates the local camera with an explicit facing mode.
- The Chat button opens the existing conversation ID using the full `ConversationScreen`; it does not create another conversation.
- The active LiveKit call remains mounted behind the conversation.
- The green in-call banner returns to the call.
- Ending an outgoing call returns immediately to the existing conversation. Ending an incoming call replaces the screen with that call's conversation.
- Full-screen conversation/call loading messages were removed.
- The conversation composer uses all iOS safe-area edges.

## Install the patch

Copy the contents of this patch into the root of the project and allow matching files to be replaced.

No new npm package is required. Keep the existing package lock.

## Apply the SQL migration

From the project root:

```bash
npx supabase@latest login
npx supabase@latest link --project-ref YOUR_PROJECT_REF
npx supabase@latest db push
```

The new migration is:

```text
supabase/migrations/20260807000100_berries_chat_call_routing_navigation_repair.sql
```

It preserves the receiver ringing acknowledgement and ensures call-participant changes are available through Supabase Realtime.

## Deploy the notification function

```bash
npx supabase@latest functions deploy chat-call-notify
```

## Create a new iOS build

A new native build is required because `berries-incoming.wav` was added to the Expo Notifications native sound bundle.

Increase the iOS build number, then run:

```bash
eas build --platform ios --profile production
eas submit --platform ios --latest
```

## Required two-phone test

1. Keep receiver offline and call: caller displays `Calling…`; no receiver acknowledgement exists.
2. Put receiver online and open the incoming screen: caller changes to `Ringing…` and hears ringback.
3. Receiver hears the incoming ringtone only.
4. Answer: both pre-call sounds stop before LiveKit opens; duration begins.
5. Audio call starts through the earpiece.
6. Speaker button sends audio to loudspeaker; pressing again returns it to earpiece.
7. Video call always uses loudspeaker.
8. Flip camera twice: front → back → front.
9. Open Chat during the call: the original conversation and its existing messages appear; the call remains active behind it.
10. Tap the green call banner to return to the call.
11. End the call and confirm the conversation appears without an opening/loading page.
