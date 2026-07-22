# BERRIES PRIVATE TEACHER — Sprint 1 Module 4 Change Report

## Goal
Finish Sprint 1 with practical management of several live classroom resources above the board.

## Added
### ClassroomResourceEngine
- Creates and tracks multiple resource layers.
- Tracks geometry, minimized state, active state, and revision.
- Produces safe realtime snapshots.

### ClassroomResourceDock
- Shows every open web resource in one compact dock.
- Focuses and restores resources.
- Closes individual resources.

## Improved
### WebResourcePanel
- Controlled layer geometry.
- Teacher-only dragging, resizing, navigation, minimize, and close.
- Student follow-only mode.
- Active-layer ordering.

### LiveClassroomScreen
- Renders multiple resources rather than one temporary resource.
- Keeps every resource above the permanent board.

## Validation
Targeted TypeScript syntax validation passed for all nine added or modified classroom files.

## Not changed
- Other Berries services.
- Matching, registration, tracking, earnings, or admin screens.
- Supabase schema, functions, policies, or storage.
- Existing whiteboard persistence, media, chat, materials, or presentation engines.
