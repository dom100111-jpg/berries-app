# Chat Sprint 5 test checklist

## Studio photo

- Open Chat → Stream → `+`.
- Tap **Edit photo** and select a photo.
- Rotate and flip the photo.
- Test Square, Portrait, and Story crops.
- Test Undo and Redo.
- Add a text overlay and change its position/size.
- Save the draft, leave Studio, reopen it, and confirm the edits return.
- Post it and confirm the rendered photo and text appear in Stream.

## Studio video

- Open Studio → New video.
- Change trim start and end.
- Test 0.5×, 1×, 1.5×, and 2× playback.
- Mute/unmute original audio.
- Add a text overlay.
- Save, reopen, and confirm the edit settings return.
- Post it and confirm Stream applies the trim loop, speed, mute default, and overlay.

## Quick Post

- Open Studio → Quick post.
- Confirm the existing multi-photo/multi-video posting flow still works.
- Confirm uploads still use FileSystem Legacy → Base64 → ArrayBuffer → Supabase Storage.

## Live

Use two signed-in devices/accounts.

- Device A: Stream → Live → Go Live.
- Confirm camera and microphone start for the host.
- Device B: open Live Now and join Device A.
- Confirm Device B sees and hears Device A.
- Send comments from both devices.
- Tap hearts and confirm reactions appear.
- Confirm viewer count updates.
- Host: test mute, camera off/on, and camera flip.
- Host: end the live and confirm the viewer receives the ended message.
- Test a followers-only broadcast with a follower and non-follower account.

## Regression

- Chat conversation list still opens.
- ConversationHelper translation remains unchanged.
- Photos, videos, documents, and voice notes still send.
- Contact/QR discovery still opens.
- Audio/video calls still work.
- Private Teacher still opens and works unchanged.
