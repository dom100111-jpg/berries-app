# Berries Private Teacher — Sprint 5 (Modules 1–4)

This patch contains **only the files added or changed for Sprint 5**. It does not contain the whole Berries project.

## What Sprint 5 installs

### Module 1 — Homework
- Teacher creates and publishes homework for a lesson/student.
- Student submits or resubmits written work.
- Teacher grades the submission and writes feedback.
- The grade is automatically added to the gradebook.

### Module 2 — Assessments
- Teacher creates quizzes, tests, practice activities and exams.
- Supports multiple-choice, true/false, short-answer and long-answer questions.
- Objective questions can be auto-graded.
- Written answers remain for teacher review.
- Final assessment grades are automatically added to the gradebook.

### Module 3 — Gradebook and progress
- Central gradebook for homework and assessments.
- Teacher progress reports with strengths, growth areas and next steps.
- Student results dashboard.
- Guardian-visible published reports.

### Module 4 — Parents and learning groups
- Teacher creates secure guardian invitation codes.
- Guardian accepts the code using their own signed-in account.
- Guardian can view permitted homework, assessments, grades and reports.
- Teacher can create classes/groups and add existing students.
- Private Teacher administrators can monitor schools/classes, pause classes and revoke unsafe guardian access.

## Install the files

1. Make a backup copy of your current `berries-work` project.
2. Extract this ZIP.
3. Copy the included `app`, `src`, and `supabase` folders.
4. Paste them into the root of your existing `berries-work` project.
5. Choose **Merge** for folders and **Replace** for the three existing files listed below.

## Run the SQL

Open Supabase Dashboard → SQL Editor → New query.

Open and copy the **entire** contents of:

`supabase/migrations/20260723000100_berries_private_teacher_sprint5_learning_ecosystem.sql`

Paste it into the SQL Editor and press **Run** once.

The migration is designed to be re-runnable. It creates the Sprint 5 tables, indexes, access policies and RPC functions.

## Packages

No new npm package is required for Sprint 5.

## Restart the app

From the project root:

```bash
npx expo start --clear
```

For a native development build, rebuild only when your existing project setup requires it. Sprint 5 itself adds no native package.

## Where to find Sprint 5

Teacher:
`Private Teacher → Teacher Dashboard → Learning`

Student:
`Private Teacher → My Learning`

Parent/guardian:
`Private Teacher → Parent Access`

Private Teacher administrator:
`Private Teacher Admin → Learning`

## Important account flow

1. The teacher must already have an accepted lesson with the student.
2. Homework and assessments are linked to that lesson.
3. The teacher creates a guardian code from the **Families** tab.
4. The guardian signs in using a separate account and enters the code in **Parent Access**.
5. When the teacher entered a guardian email, the guardian must sign in using that same email.

## SQL dependency order

The database should already have these before Sprint 5:

1. Private Teacher base migrations
2. Sprint 1 migrations
3. Sprint 2 migrations
4. Corrected Sprint 3 migration
5. Sprint 4 AI migration
6. Sprint 5 migration included here

Do not run Sprint 5 before the Private Teacher lesson/profile tables exist.
