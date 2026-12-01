-- Training Needs Identification (TNI): manager observation form submissions.
-- Run once in the Supabase SQL Editor.
--   * Managers, admins and HR can submit the form.
--   * A manager sees only their own submissions; admin / hr see everyone's.
--   * Only admin / hr can delete a submission.

create table if not exists public.tni_submissions (
  id            text primary key,
  manager_id    uuid not null,
  manager_name  text not null,
  team          text,
  observed_on   date not null default current_date,
  ratings       jsonb not null,           -- [{ topic, score (1-5), focus (recruiter names) }]
  average       numeric(3,1) not null,
  overall_notes text,
  created_at    timestamptz not null default now()
);

create index if not exists idx_tni_manager on public.tni_submissions(manager_id);

alter table public.tni_submissions enable row level security;

drop policy if exists "tni_insert_own" on public.tni_submissions;
create policy "tni_insert_own"
  on public.tni_submissions for insert
  to authenticated
  with check (
    manager_id = auth.uid()
    and exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr','manager'))
  );

drop policy if exists "tni_select" on public.tni_submissions;
create policy "tni_select"
  on public.tni_submissions for select
  to authenticated
  using (
    manager_id = auth.uid()
    or exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr'))
  );

drop policy if exists "tni_delete_admin" on public.tni_submissions;
create policy "tni_delete_admin"
  on public.tni_submissions for delete
  to authenticated
  using (exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')));
