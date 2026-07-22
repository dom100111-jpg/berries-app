# Berries Classroom OS — Phase 2 release notes

Phase 2 is implemented as version `2.0.0` of the independent classroom engine.
The Private Teacher service still owns discovery, requests, acceptance,
scheduling and payment; an accepted lesson launches the reusable classroom.

The update adds Materials Studio, reusable private shelves, class sharing,
resumable file uploads, document reading state, draggable teaching objects,
richer object manipulation, chat translation and attachments, screen sharing,
eight classroom layouts and expanded teacher permissions. The final whiteboard
action path continues to broadcast immediately and persist through the Phase 1
RPC/outbox so completed strokes remain visible and survive reconnects.

Code checks completed for this package:

- Classroom TypeScript target passes without errors.
- Expo Doctor passes all 18 checks.
- Expo public config resolves the LiveKit, WebRTC and Apple-target plugins.
- Disposable iOS and Android prebuilds complete successfully. The generated
  iOS Xcode project contains `BerriesBroadcastExtension.appex`, its App Group
  and the two LiveKit screen-sharing Info.plist keys; Android contains the
  media-projection foreground-service permission.

Account-specific release work remains: add `ios.appleTeamId`, run the migration
and verification SQL, deploy the functions, build the native app and complete
the two-device checklist.
