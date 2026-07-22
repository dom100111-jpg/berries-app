# Berries Studio Module 5 — Change Report

## Final video export

- Added a render-job engine and export panel to the video editor.
- Added resolution, frame-rate, bitrate, caption burn-in and audio normalization controls.
- Added realtime/polling render progress, cancellation, retry, save and share.
- Added authenticated Supabase render orchestration.
- Added a standalone Docker/FFmpeg worker to render the full timeline.
- Added final MP4 publishing to Stream.
- Added render invalidation when the timeline changes after export.
- Preserved the existing editable timeline for future editing.

## Final renderer coverage

The worker renders:
- Multiple clips
- Trim and playback speed
- Rotation and horizontal/vertical flip
- Contain/cover canvas fit
- Background color
- Brightness, contrast and saturation
- Existing video filters
- Crossfade and supported visual transitions
- Clip audio and muted clips
- Music, sound effects, recording, extracted audio and TTS tracks
- Audio trim, speed, volume, fade, delay and loop
- Mixed and normalized audio
- Text layers
- Automatic captions and translated captions
- Caption position, color, background, opacity and font size

## Call repairs

- Caller ringback no longer stops when only the local LiveKit room connects.
- Incoming ringtone loops until answer, decline, timeout or cancellation.
- Call title/name is fixed at the top.
- Connected status is now displayed as `In call`.
- Audio-call remote avatar is draggable.
- Call controls are hidden under a plain bottom-right `+`.
- Removed shaded control circles and shadow-heavy call controls.
- Controls expand at the top of the screen.
- In-call chat is available to every participant.
- Every accepted participant can invite a visible contact.
- Invite discovery supports current and legacy contact records.

## Chat navigation and identity repairs

- Chat Home/primary Home tab now opens Stream.
- Removed Berries Services from public Chat Home.
- Removed company Settings and company Profile from public Chat navigation.
- Added Chat-only Settings and Profile screens.
- Added separate Chat identity, avatar mode, bio, privacy, theme and font preferences.
- Added privacy-aware public Chat identity resolution.
- Split Quick Post, Studio and Live creation routes.
- Added safe back-navigation fallbacks across Chat, Stream, Studio and Live.
- Added safer media library/camera error handling.

## Isolation

- No Private Teacher/Classroom source file was changed.
- Existing normal conversation data and message schema were retained.
- Existing Modules 1–4 remain installed.
- No secret or `.env` file is included in the patch delivery.
