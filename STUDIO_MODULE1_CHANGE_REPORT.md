# Studio Module 1 Change Report

## New files
- `src/BerriesChat/StudioPhotoCanvas.tsx`
- `src/BerriesChat/StudioPhotoEditorScreen.tsx`
- `src/BerriesChat/StudioPhotoUtils.ts`
- `src/BerriesChat/StudioProjectEditorScreen.tsx`

## Modified files
- `app/chat/studio/[projectId].tsx`
- `src/BerriesChat/StudioTypes.ts`
- `src/BerriesChat/StudioEngine.ts`
- `package.json`
- `app.json`

## Safety
- Private Teacher files were not changed.
- Chat conversations, translation helper, contact discovery, calls, Stream feed and Live functions were not redesigned.
- Video projects continue opening the existing video editor. Only image projects are routed to the new photo editor.
- No database migration is included because the existing Studio and Stream schema already stores the expanded edit manifest as JSON.
