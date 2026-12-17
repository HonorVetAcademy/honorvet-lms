-- Track how each enrolment came about: assigned by an admin/trainer, self-enrolled by the learner,
-- or created by a learning path. Run once in the Supabase SQL Editor.
--   * Existing assignments with a known assigner are labelled 'assigned'.
--   * Older rows with no assigner stay blank, and the Reports page shows them as "Not recorded"
--     (they could have been self-enrolled, from a learning path, or assigned before tracking existed).
--   * Learning paths now also record who assigned them.

alter table public.enrollments add column if not exists enrollment_source text;

alter table public.enrollments drop constraint if exists enrollments_source_check;
alter table public.enrollments add constraint enrollments_source_check
  check (enrollment_source is null or enrollment_source in ('assigned', 'self', 'path'));

update public.enrollments set enrollment_source = 'assigned'
where enrollment_source is null and assigned_by is not null;

alter table public.path_enrollments add column if not exists assigned_by uuid;
