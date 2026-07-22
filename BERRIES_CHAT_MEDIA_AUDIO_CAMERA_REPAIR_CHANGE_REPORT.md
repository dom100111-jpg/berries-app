# Berries Chat Media Repair — Change Report

## Remote call audio

- Removed competing manual iOS audio-session start/stop ownership from the call room.
- Connected LiveKit iOS audio management to the WebRTC playout/recording engine lifecycle.
- Kept only the earpiece/loudspeaker route under the speaker control.
- Set new remote LiveKit tracks to full playback volume.
- Audio calls default to earpiece; video calls default to loudspeaker.

## Camera

- Camera on/off and camera flip are separate actions.
- Flip restarts the active LiveKit camera track with `user` or `environment` facing mode.
- Flip is a dedicated plain icon in the video-call controls.

## Conversation navigation

- Removed the second conversation-screen implementation from the active route.
- Normal Chat and in-call Chat now render the same `ConversationScreen` with the same conversation ID.
- In-call Chat is an overlay; it does not redirect through a blank route.
- Ending the call returns to the existing conversation.

## UI

- Reduced call controls to compact icon-only touch targets.
- Removed shaded control circles and the large shaded bottom control panel.
- Tapping the call surface hides or restores controls.

## Presence and typing

- Added authenticated heartbeat RPC for online/last-seen status.
- Added authenticated typing RPC restricted to conversation members.
- Added Realtime updates for both states.
