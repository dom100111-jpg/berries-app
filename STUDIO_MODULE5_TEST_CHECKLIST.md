# Berries Studio Module 5 — Test Checklist

## SQL and server

- [ ] Module 5 migration applied successfully
- [ ] `berries_studio_render_jobs` exists
- [ ] `berries_chat_preferences` exists
- [ ] Render jobs appear in Supabase Realtime
- [ ] `studio-video-render` Edge Function deployed
- [ ] Worker `/health` returns `{"ok":true}`
- [ ] Worker and Edge Function share the same secret
- [ ] Worker has the service-role key only in protected server environment

## Studio export

- [ ] 480p render completes
- [ ] 720p render completes
- [ ] 1080p render completes
- [ ] 24 fps render completes
- [ ] 30 fps render completes
- [ ] 60 fps render completes
- [ ] Render progress updates
- [ ] Render can be cancelled
- [ ] Failed render displays a useful error
- [ ] Render again creates a new job
- [ ] Final MP4 saves to device
- [ ] Final MP4 opens in share sheet
- [ ] Stream post uses final rendered MP4
- [ ] Editing after render marks final output outdated

## Timeline content

- [ ] Multiple clips render in correct order
- [ ] Trim and speed are correct
- [ ] Rotation/flip/fit are correct
- [ ] Filters and adjustments are visible
- [ ] Transitions are visible
- [ ] Clip audio is synchronized
- [ ] Music and SFX are mixed
- [ ] Voice recording is mixed
- [ ] Extracted audio is mixed
- [ ] TTS audio is mixed
- [ ] Audio fades and volume are correct
- [ ] Looping audio repeats
- [ ] Automatic captions are visible
- [ ] Translated captions are visible
- [ ] Caption styling is preserved

## Home and creation navigation

- [ ] Home tab opens Stream
- [ ] Chat Home does not open Berries Services
- [ ] Quick Post opens the lightweight Stream composer
- [ ] Studio opens Studio Home
- [ ] Live opens Live creation
- [ ] Settings opens Chat settings, not company settings
- [ ] Profile opens Chat profile, not company profile

## Chat settings

- [ ] Separate Chat display name saves
- [ ] Separate Chat bio saves
- [ ] Profile-avatar mode works
- [ ] Initials-avatar mode works
- [ ] Custom-avatar upload works
- [ ] Public identity is visible to another account
- [ ] Contacts-only identity is limited to contacts
- [ ] Private identity falls back to normal allowed profile information
- [ ] Theme and font choices persist

## Calls

- [ ] Caller ringback repeats until answer
- [ ] Recipient ringtone repeats until answer/decline
- [ ] Ringing stops immediately after answer
- [ ] Name appears at top
- [ ] Status changes to `In call`
- [ ] Audio-call avatar can be dragged
- [ ] Only a plain `+` is shown before controls open
- [ ] No shaded circles appear behind expanded control icons
- [ ] Mic works
- [ ] Speaker route works
- [ ] Camera toggle works
- [ ] Camera flip works
- [ ] Hangup works
- [ ] Caller can chat during call
- [ ] Recipient can chat during call
- [ ] Caller can add a participant
- [ ] Recipient can add a participant
- [ ] Added participant is visible to everyone

## Stability

- [ ] Back works from Chat inbox
- [ ] Back works from conversation
- [ ] Back works from contacts
- [ ] Back works from calls
- [ ] Back works from Stream comments/profile
- [ ] Back works from Live screens
- [ ] Back works from Studio Home/editor/templates
- [ ] Photo picker opens without crashing
- [ ] Video picker opens without crashing
- [ ] Camera opens without crashing
- [ ] Picker cancellation returns safely
- [ ] Permission denial shows an alert instead of crashing
