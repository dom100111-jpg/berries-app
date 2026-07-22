# Sprint 4 change report

## Private Teacher scope

Only `src/BerriesClassroom` and its required Supabase migration/Edge Function files were changed.

## Module 1 — AI Lesson Builder

Added a teacher-only lesson-plan generator using the live lesson title, topic, age/level, available time, output language and extra teacher instructions.

## Module 2 — AI Classroom Content

Added worksheet, quiz and reading-activity generation. The generated content can be reviewed and inserted into the permanent collaborative whiteboard as a movable text object.

## Module 3 — AI Teaching Assistant

Added explanation, simplification and language-support workflows for live teaching.

## Module 4 — AI Feedback and Marking Support

Added student feedback, rubric-based marking support and parent-feedback drafts. Results are stored in teacher-only history and can be marked as reviewed when placed on the board.

## Security and data handling

- AI API key remains inside Supabase Edge Function secrets.
- The Edge Function authenticates the caller.
- Only the classroom teacher can generate AI content.
- AI history uses Row Level Security.
- Student work and rubric inputs have server-side length limits.
- The AI prompt states that marking suggestions are provisional and teacher-reviewed.

## Sprint 3 SQL repair

The live-state table creation was rewritten so `layout_mode` is created first and its allowed-values check is added separately. The corrected migration is idempotent and can be rerun after the failed attempt.

## Validation completed

- Targeted classroom TypeScript project: passed.
- All changed TypeScript/TSX files: syntax transpilation passed.
- Patch archive integrity: checked after packaging.
