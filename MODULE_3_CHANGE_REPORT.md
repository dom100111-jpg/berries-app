# BERRIES PRIVATE TEACHER — Sprint 1 Module 3 Change Report

## Goal
Make live web resources part of the shared classroom rather than teacher-only floating windows.

## Added
- Realtime `resource-state` classroom broadcast.
- Teacher-authoritative shared resource state.
- Student read-only following of teacher resources.
- Resource state in the Connected Display payload.

## Modified
- `ClassroomRealtime.ts`
- `ClassroomSession.ts`
- `ClassroomTypes.ts`
- `ConnectedDisplayEngine.ts`
- `LiveClassroomScreen.tsx`
- `WebResourcePanel.tsx`

## Boundary
No database persistence was added. Resource state belongs to the active live classroom session and is transmitted through the existing realtime channel.
