# BERRIES PRIVATE TEACHER — Sprint 1 Module 1 Installation

## Module
Board-first Universal Search foundation.

## Install
Copy the included files into the same paths in the master project:

- `src/BerriesClassroom/UniversalSearchEngine.ts` (new)
- `src/BerriesClassroom/UniversalSearchPanel.tsx` (new)
- `src/BerriesClassroom/LiveClassroomScreen.tsx` (replace)
- `src/BerriesClassroom/index.ts` (replace)

No package installation and no Supabase migration are required for this module.

## Test
1. Open a scheduled Private Teacher classroom as a teacher.
2. Confirm the classroom board opens normally and remains visible.
3. Tap the magnifying-glass button in the classroom header.
4. Confirm Universal Search opens as a floating panel on top of the board.
5. Drag the panel using its header.
6. Search for an uploaded material by title or type.
7. Search for a teaching tool such as `timer`, `ruler`, `map`, or `calculator`.
8. Open a material, add it to the board, or present it.
9. Add a teaching tool and confirm it appears on the existing board.
10. Confirm closing search returns to the unchanged classroom board.

## Locked behavior
- The board is never replaced by a search screen.
- Search results operate inside the classroom.
- Connected Display remains an extension of the same classroom.
- Existing Private Teacher and other Berries service routes are not changed.
