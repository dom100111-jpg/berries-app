# Berries Chat Sprint 3 Test Checklist

Use two real accounts on two native devices.

## Installation

- [ ] Sprint 3 SQL completes successfully
- [ ] `chat-call-token` is deployed
- [ ] `chat-call-notify` is deployed
- [ ] A new native build is installed on both devices
- [ ] Both users opened the new build once while signed in

## Audio call

- [ ] Open a direct conversation
- [ ] Tap the phone button
- [ ] Receiver sees the incoming-call screen while the app is open
- [ ] Receiver can accept
- [ ] Both users hear each other
- [ ] Mute and unmute work
- [ ] Speaker and earpiece switching work
- [ ] Either person can end the call
- [ ] Both devices return to the conversation
- [ ] Call appears in Calls history with duration

## Video call

- [ ] Tap the video button
- [ ] Receiver can accept
- [ ] Local and remote video appear
- [ ] Camera off/on works
- [ ] Front/back camera switching works
- [ ] Microphone and speaker controls work
- [ ] Ending the call updates both devices

## No-answer states

- [ ] Receiver can decline
- [ ] Caller returns to chat after decline
- [ ] Unanswered call becomes missed after about 45 seconds
- [ ] Receiver's Calls history displays the missed call in red
- [ ] Caller can cancel a ringing call

## Realtime and notifications

- [ ] Incoming screen opens when receiver's app is active
- [ ] Incoming push notification appears when receiver's app is backgrounded
- [ ] Tapping the push opens the incoming-call screen
- [ ] Cancelling/declining on one device closes the call state on the other

## Regression

- [ ] Chat list still loads
- [ ] Exact email/phone/QR contact discovery still works
- [ ] ConversationHelper translator still works
- [ ] Message `T` translation button still works
- [ ] Photos, videos, documents and voice notes still upload using the existing Base64-to-ArrayBuffer workflow
- [ ] Private Teacher remains unchanged
