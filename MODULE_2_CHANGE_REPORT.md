# BERRIES PRIVATE TEACHER — Sprint 1 Module 2 Change Report

## Goal
Connect real web resources to the Module 1 Universal Search foundation without turning search into a separate application or removing the classroom board.

## Added
### WebSearchProvider
- Adds Google, Bing, DuckDuckGo, and YouTube as Universal Search providers.
- Builds encoded search URLs from the teacher's classroom query.
- Accepts only HTTP and HTTPS addresses for direct navigation.
- Keeps provider logic outside the classroom screen so future providers can be added without redesigning the board.

### WebResourcePanel
- Opens a live website inside the classroom board frame.
- Supports dragging from the header.
- Supports resizing from the lower-right corner.
- Includes Back, Forward, Reload, address entry, and Go controls.
- Supports inline web media through the existing `react-native-webview` dependency.
- Closes without changing or replacing the underlying board.

## Modified
### UniversalSearchEngine
- Added web-provider results after local material and classroom-tool results.
- Preserved Module 1 local search ranking and behavior.

### UniversalSearchPanel
- Added visual web-provider result cards.
- Routes selected web searches into the live classroom resource window.
- Preserved Open, Board, Present, and teaching-tool actions.

### LiveClassroomScreen
- Hosts the web resource window inside the permanent board frame.
- Keeps the search-to-resource transition within the same classroom.

### BerriesClassroom index
- Exports the new web provider and live resource panel.

## Validation
- `npx tsc --noEmit --project tsconfig.classroom.json` completed successfully.

## Not changed
- Ride, Marketplace, Wallet, Clothing, and other Berries services.
- Private Teacher matching, registration, lesson routing, tracking, earnings, or admin screens.
- Supabase schema, policies, functions, or storage.
- Existing Connected Display implementation.
- Existing whiteboard object persistence or realtime drawing behavior.

## Module boundary
This module creates live teacher-controlled web layers. Shared synchronization of those live web layers to students and Connected Display is intentionally left for a later module so synchronization can be added cleanly without weakening the board or current realtime engines.
