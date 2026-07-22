# Berries Private Teacher — Sprint 4 installation

This patch is limited to the Private Teacher classroom. It does not replace the full Berries project.

## What Sprint 4 installs

### Module 1 — AI Lesson Builder
- Lesson objectives
- Timed lesson sequences
- Differentiation
- Checks for understanding
- Exit activities

### Module 2 — AI Classroom Content
- Worksheets
- Quizzes and answer keys
- Reading passages
- Vocabulary and comprehension activities

### Module 3 — AI Teaching Assistant
- Topic explanations
- Age-level simplification
- Classroom language and translation support

### Module 4 — AI Feedback and Marking Support
- Student feedback drafts
- Rubric-based marking support
- Parent feedback drafts
- Teacher review history

The teacher remains responsible for checking facts, translations, suitability, feedback and marks.

## Step 1 — Copy the files

Extract this patch ZIP. Copy the included `src` and `supabase` folders into the root of your existing `berries-work` project.

Choose **Merge** for folders and **Replace** for matching files.

Do not copy `node_modules`, and do not delete any unrelated project files.

## Step 2 — Fix the Sprint 3 SQL

The earlier Sprint 3 SQL failed near the inline `layout_mode` check. This patch includes a rewritten version where the check constraint is added separately.

Open Supabase Dashboard → SQL Editor and run this complete file first:

`supabase/migrations/20260721000100_berries_classroom_sprint3_live_teaching.sql`

Do not run only one line. Open the file, copy everything, paste it into a new SQL query, and press **Run**.

## Step 3 — Run the Sprint 4 SQL

After Sprint 3 succeeds, run:

`supabase/migrations/20260722000100_berries_classroom_sprint4_ai_teacher.sql`

This creates the private teacher AI generation history, review status, RLS policies and teacher-only RPC functions.

## Step 4 — Add the AI provider secret

Never put the OpenAI key inside the Expo app or `src/lib/supabase.ts`.

Using Supabase CLI from the project root:

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase secrets set OPENAI_API_KEY="YOUR_OPENAI_API_KEY"
npx supabase secrets set OPENAI_MODEL="gpt-5-mini"
```

`OPENAI_MODEL` is optional because the function already defaults to `gpt-5-mini`.

You can also add the same secrets from the Supabase Dashboard Edge Functions secret/settings area.

## Step 5 — Deploy the Sprint 4 Edge Function

From the project root:

```bash
npx supabase functions deploy classroom-ai
```

The Expo app calls this function securely through the signed-in Supabase session. The API key stays on the server.

## Step 6 — Restart Expo

```bash
npx expo start --clear
```

Open a live Private Teacher classroom as the teacher. A purple robot icon appears in the classroom header. Students do not receive the AI-generation controls.

## Step 7 — Test

1. Open the robot icon.
2. Generate a lesson plan.
3. Generate a worksheet or quiz.
4. Use Explain or Simplify.
5. Paste sample work into Feedback or Marking Support.
6. Tap **Review and add to board**.
7. Close and reopen AI Teacher, then open History.
8. Confirm students cannot open the AI Teacher panel.

## Important

- AI content is stored only after a teacher generates it.
- The history table is protected by RLS and is limited to the lesson teacher.
- Do not paste unnecessary student-identifying information into AI prompts.
- Feedback and grade suggestions are drafts, never automatic final decisions.
