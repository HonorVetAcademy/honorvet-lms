-- Due dates on course assignments. Run once in the Supabase SQL Editor.
-- The date is chosen when assigning a course (Assign Courses / Manage Courses). Learners see it on their
-- course cards, and Reports shows it with an Overdue flag once it has passed and the course is not completed.

alter table public.enrollments add column if not exists due_date date;
