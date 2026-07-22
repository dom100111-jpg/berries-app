# BERRIES PRIVATE TEACHER — Sprint 1 Module 2 Installation

## Module
Board-first live web resources for Universal Search.

## Install
Copy the included files into the same paths in the master project:

- `src/BerriesClassroom/WebSearchProvider.ts` (new)
- `src/BerriesClassroom/WebResourcePanel.tsx` (new)
- `src/BerriesClassroom/UniversalSearchEngine.ts` (replace)
- `src/BerriesClassroom/UniversalSearchPanel.tsx` (replace)
- `src/BerriesClassroom/LiveClassroomScreen.tsx` (replace)
- `src/BerriesClassroom/index.ts` (replace)

No package installation is required because the master project already contains `react-native-webview`.
No Supabase migration or Edge Function deployment is required.

## Test
1. Open a scheduled Private Teacher classroom.
2. Confirm the classroom board opens normally.
3. Open Universal Search using the magnifying-glass button.
4. Enter a topic with at least two characters, for example `parts of a plant`.
5. Confirm local materials and classroom tools still appear when relevant.
6. Confirm Google, Bing, DuckDuckGo, and YouTube search choices appear.
7. Open one of the web choices.
8. Confirm the live website opens in a floating window above the existing board.
9. Drag the window using its top header.
10. Resize it using the lower-right resize handle.
11. Test Back, Forward, Reload, the address field, and Go.
12. Close the web resource and confirm the classroom board remains unchanged.

## Locked behavior
- Search never replaces the classroom.
- Web resources remain above the permanent board.
- The resource window is movable and resizable.
- Connected Display remains an extension of the classroom rather than a separate app.
- No other Berries service is changed.
