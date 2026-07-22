# Berries Chat media controls hotfix

- Kept caller ringback and receiver ringtone in separate execution paths.
- Removed explicit receiver-side vibration from the foreground incoming-call screen.
- Moved Android incoming calls to a new non-vibrating notification channel.
- Added reliable iOS earpiece/loudspeaker routing by changing both the audio-session configuration and selected output.
- Reapplies the selected output after LiveKit connects and after the app returns to the foreground.
- Replaced the ineffective camera toggle with LiveKit local video-track restart using explicit `user` and `environment` facing modes.
- Preserves the selected camera facing when video is turned off and back on.
- Mirrors only the front-camera preview.
- Did not modify Stream, Studio, Private Teacher, normal Chat messages, database schema, packages, or audio assets.
