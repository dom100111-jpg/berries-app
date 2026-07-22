# Berries Classroom OS — Phase 2 manifest

## Phase 2 product boundary

Phase 2 turns the persistent Phase 1 classroom into a teaching workspace while
keeping the shared board as the center of the screen.

Included:

- Materials Studio with private and class shelves, folders, search, categories,
  100 MB uploads and resumable uploads above 6 MB.
- PDF, image, audio, video, PowerPoint, Word, spreadsheet, book and other file
  metadata/storage support.
- Private-open versus share-to-class/present workflows with teacher-controlled
  student permissions.
- Document workspace with page navigation, zoom, find, bookmarks, private page
  notes and per-user last position.
- Draggable board material cards and categorized teaching objects.
- Board-object move, resize, rotate, duplicate, lock, group, layers and delete,
  all stored as durable vector actions.
- Infinite-board minimap, follow-teacher camera and stylus/pressure input exposed
  by the device operating system.
- Class chat attachments, replies, six reactions, pins and per-message
  translation.
- Screen sharing, Board/Floating/Split/Video/Presentation/Document/Gallery/Focus
  layouts and synchronized teacher layout/presentation controls.
- Teacher controls for drawing, speech, chat, file sharing, presenting, screen
  sharing, camera, mute, hand lowering and participant removal.
- Supabase Storage/RLS/RPC/Realtime persistence and secure LiveKit moderation.

Locked outside Phase 2:

- AI teacher/agent and generated lessons.
- Games-platform connectors and hosted quiz engines.
- Google/Berries search gateway.
- Homework, grading, parent portal and school administration.
- Full lesson recording and whiteboard replay export.

Those belong to later versioned phases and are not silently coupled to the
Phase 2 classroom engine.

## Main implementation files

Engine and UI:

```text
src/BerriesClassroom/ClassroomSession.ts
src/BerriesClassroom/ClassroomRealtime.ts
src/BerriesClassroom/ClassroomTypes.ts
src/BerriesClassroom/MaterialsEngine.ts
src/BerriesClassroom/PresentationEngine.ts
src/BerriesClassroom/TranslationEngine.ts
src/BerriesClassroom/LayoutEngine.ts
src/BerriesClassroom/TeachingTools.ts
src/BerriesClassroom/MaterialsStudioPanel.tsx
src/BerriesClassroom/MaterialViewer.tsx
src/BerriesClassroom/ClassroomChatPanel.tsx
src/BerriesClassroom/ClassroomLayoutPanel.tsx
src/BerriesClassroom/SelectionActionBar.tsx
src/BerriesClassroom/ClassroomMediaRoom.tsx
src/BerriesClassroom/TeacherControlsPanel.tsx
src/BerriesClassroom/InfiniteWhiteboard.tsx
src/BerriesClassroom/LiveClassroomScreen.tsx
```

Backend and native build:

```text
supabase/migrations/20260718000100_berries_classroom_phase2.sql
supabase/verification/berries_classroom_phase2_verify.sql
supabase/functions/classroom-translate/
supabase/functions/classroom-media-control/
supabase/functions/classroom-media-token/
targets/BerriesBroadcastExtension/
app.json
package.json
package-lock.json
```

## Required external actions

The source implementation is complete in the supplied project, but release
sign-off still requires the project owner to run the migration, deploy the Edge
Functions, add their own Apple Team ID, build native binaries and perform the
two-device acceptance checklist. Those actions use the owner's Supabase, Apple,
LiveKit and optional translation-provider accounts and cannot be completed by
copying files alone.

