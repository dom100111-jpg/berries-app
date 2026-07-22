# Sprint 3 Change Report — Private Teacher Only

## Added
- `ClassroomLiveState.ts`: database-backed live layout, forced teacher-follow, focus target, and durable classroom resource state.
- `ClassroomRecoveryEngine.ts`: local participant recovery for layout, follow preference, and last open material.
- `20260721000100_berries_classroom_sprint3_live_teaching.sql`: live-state storage, RLS, RPCs, attendance report, Realtime publication, and Connected Display recovery.

## Updated
- `ClassroomRealtime.ts`: reconnectable channel configuration and live-state Postgres subscription.
- `ClassroomSession.ts`: automatic reconnect, heartbeat, catch-up, pending-change state, durable resource restoration, and shared live-state control.
- `LiveClassroomScreen.tsx`: connection/retry UI, recovery, forced teacher-follow behavior, and durable shared layout handling.
- `TeacherControlsPanel.tsx`: force-follow switch and student connection-time information.
- `ConnectedDisplayEngine.ts`: presentation and shared live state included in display broadcasts.
- `ClassroomMediaRoom.tsx`: explicit LiveKit track typing so the classroom TypeScript target remains strict-clean.
- `index.ts`: exports the new Sprint 3 engines.

## Not included
- AI lesson generation or AI grading. Those belong to Sprint 4.
- Homework, gradebook, parent portal, and school administration. Those belong to Sprint 5.
- Server-side lesson recording. That requires a separate LiveKit Egress, consent, storage, and retention implementation.
