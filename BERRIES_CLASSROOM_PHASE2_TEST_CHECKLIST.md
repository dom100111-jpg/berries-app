# Berries Classroom OS — Phase 2 two-device acceptance test

Use two physical devices with the new native build. Use one teacher account and
one student account, both joined through the same accepted Private Teacher
lesson. Mark a line complete only when both devices show the expected result.

## A. Preflight

- [ ] Phase 1 and Phase 2 migrations completed successfully.
- [ ] Every row from `berries_classroom_phase2_verify.sql` is `true`.
- [ ] `classroom-media-token`, `classroom-media-control` and
      `classroom-translate` are deployed.
- [ ] Both devices use the same new build, not Expo Go.
- [ ] Camera and microphone permissions were granted on both devices.

## B. Join, video and class presence

- [ ] Teacher and student enter the same scheduled classroom.
- [ ] Both active video bubbles appear and show the correct names.
- [ ] Camera, microphone, mute status, hand raising and reactions synchronize.
- [ ] Teacher can mute the student, disable their camera and remove them.
- [ ] Floating bubbles can be dragged, resized, minimized and pinned.

## C. Shared board regression

- [ ] Teacher pencil strokes appear while drawing and remain after release on
      the student device.
- [ ] Shapes, text, highlighter and eraser persist on both devices.
- [ ] A board-template change appears on both devices without erasing objects.
- [ ] Teacher leaves and rejoins; template, objects and camera restore.
- [ ] Student is view-only until **Board access** is enabled.
- [ ] Enabled student work appears for everyone; disabling access stops new
      student changes without deleting existing work.
- [ ] Undo/redo, clear and erase synchronize for the whole class.
- [ ] Pan, pinch zoom, compatible stylus/Apple Pencil input, minimap navigation
      and student **Follow teacher** work.

## D. Canva-style board objects

- [ ] Add a class material and a built-in teaching object to the board.
- [ ] Move and resize each object; the other device receives the final state.
- [ ] Rotate, duplicate, lock/unlock, bring forward and send backward.
- [ ] Group two objects, move the group, duplicate the group and ungroup it.
- [ ] Delete an object/group and verify that it disappears on both devices.
- [ ] Tap a material card and open the correct file.

## E. Materials Studio and shelves

- [ ] Create a private folder on **My shelf**.
- [ ] Upload a PDF, image and audio file into that folder.
- [ ] Upload a file larger than 6 MB and confirm progress reaches 100% without
      restarting after a temporary network interruption.
- [ ] Private items are invisible to the student.
- [ ] Share an item to **Class shelf**; it appears on the student device live.
- [ ] Unshare it; it disappears from that classroom but remains on the owner's
      private shelf.
- [ ] Open PDF/document content, navigate pages, zoom, search, bookmark a page
      and save page notes.
- [ ] Close and reopen the material; last page, zoom, bookmarks and notes
      restore for that user.
- [ ] Upload/open existing video and audio files. Confirm no camera recording is
      offered by the attachment picker.
- [ ] Search and category filters find built-in math, literacy, science,
      geography, health, music, early-learning, game and technology objects.

## F. Presentation and screen sharing

- [ ] Teacher presents a class-shelf item; it opens on the student device.
- [ ] Teacher page and zoom changes synchronize live.
- [ ] Stop presentation; both devices return to the board layout.
- [ ] Teacher selects Board, Floating, Split, Video, Presentation, Document,
      Gallery and Focus layouts; the selected teacher view synchronizes.
- [ ] Teacher starts screen sharing and the student sees the live shared screen.
- [ ] Give the student **Can share screen**, test it, then revoke permission and
      confirm an active student share stops.

## G. Class chat

- [ ] Send messages in both directions.
- [ ] Reply to a message, add each reaction type and let the teacher pin/unpin.
- [ ] Attach a PDF, image and audio file; the recipient opens the same item.
- [ ] Translate a message into at least two configured languages.
- [ ] Disable student chat; sending and reactions are blocked.
- [ ] Enable **Can share files**; student can attach/share. Revoke it and confirm
      new class attachments are blocked.

## H. Permission and isolation checks

- [ ] Student cannot present until **Can present materials** is enabled.
- [ ] A teacher can manage an already-shared student file but cannot take a
      private student file.
- [ ] Sign in as an account outside the lesson and confirm it cannot open the
      classroom, list its shelf, read a signed file or invoke Phase 2 RPCs.
- [ ] Direct message-table insert/update/delete is rejected; app RPC messaging
      continues to work.

## I. Reconnect and persistence

- [ ] Turn Wi-Fi off while drawing; local state remains and shows a queued sync.
- [ ] Restore Wi-Fi; queued final actions reach the other device once.
- [ ] Background and reopen each app; participants reconnect without clearing
      the board.
- [ ] End and reopen the lesson; board, class files, chat and reading progress
      restore as designed.

## Release sign-off

Phase 2 is accepted only when all blocking failures above are resolved on both
iOS and Android builds that you intend to release. Record device model, OS,
build number and failing step whenever reporting a problem.

