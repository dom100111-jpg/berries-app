# Sprint 5 test checklist

Use at least three test accounts:
- one approved teacher account
- one student account with an accepted lesson
- one separate parent/guardian account

## 1. Installation
- [ ] The Sprint 5 SQL runs successfully.
- [ ] `npx expo start --clear` starts the app.
- [ ] Teacher Dashboard shows the **Learning** tile.
- [ ] Student Private Teacher hub shows **My Learning**.
- [ ] Parent Access screen opens.
- [ ] Private Teacher Admin shows the **Learning** tile.

## 2. Homework flow
- [ ] Teacher opens Learning → Homework.
- [ ] Teacher selects a student and publishes homework.
- [ ] Student sees it under My Learning → Homework.
- [ ] Student submits an answer.
- [ ] Teacher sees the submission.
- [ ] Teacher saves a score and feedback.
- [ ] Student sees the score and feedback.
- [ ] The item appears in the Gradebook.

## 3. Assessment flow
- [ ] Teacher creates a quiz/test with a question.
- [ ] Student sees and answers it.
- [ ] Multiple-choice or true/false is auto-graded when an answer key is provided.
- [ ] Written answers appear for teacher review.
- [ ] Teacher can save the final score and feedback.
- [ ] The assessment appears in the Gradebook.

## 4. Progress report
- [ ] Teacher publishes a progress report.
- [ ] Student sees it under Results.
- [ ] Strengths, growth areas and next steps display correctly.

## 5. Guardian flow
- [ ] Teacher creates a guardian invitation code.
- [ ] Guardian signs in using a separate account.
- [ ] Guardian enters the code in Parent Access.
- [ ] Guardian can see the linked student.
- [ ] Guardian can see homework, results and published progress reports.
- [ ] A student cannot accept their own guardian invitation.

## 6. Class/group flow
- [ ] Teacher creates a class.
- [ ] Selected student is added.
- [ ] The class appears in the Families tab.
- [ ] Student sees the class under My Learning data after refresh.

## 7. Access-control checks
- [ ] Another teacher cannot open or grade the first teacher's work.
- [ ] An unrelated student cannot read another student's work.
- [ ] An unlinked guardian cannot view student data.
- [ ] Student dashboard does not expose assessment answer keys.

## 8. Administration flow
- [ ] Private Teacher admin opens Learning Administration.
- [ ] Academic activity, guardian, school and class totals load.
- [ ] Admin can pause and reactivate a class.
- [ ] Admin can revoke and restore a guardian link.
- [ ] A non-admin account cannot open the administration RPC.
