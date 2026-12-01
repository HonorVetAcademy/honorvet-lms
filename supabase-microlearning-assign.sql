-- Microlearning assignments: assign videos to learners and track completion.
-- Run once in the Supabase SQL Editor (after supabase-microlearning.sql and supabase-microlearning-views.sql).
--   * Admin / hr assign videos to people, optionally with a due date.
--   * A learner can see only their own assignments. Admin / hr see everyone's.
--   * Progress is not stored here: it is worked out from micro_video_views (watch time).

create table if not exists public.micro_video_assignments (
  id          text primary key,
  video_id    text not null references public.micro_videos(id) on delete cascade,
  user_id     uuid not null,
  assigned_by uuid,
  assigned_at timestamptz not null default now(),
  due_date    date,
  unique (video_id, user_id)
);

create index if not exists idx_mva_video on public.micro_video_assignments(video_id);
create index if not exists idx_mva_user  on public.micro_video_assignments(user_id);

alter table public.micro_video_assignments enable row level security;

drop policy if exists "mva_select" on public.micro_video_assignments;
create policy "mva_select"
  on public.micro_video_assignments for select
  to authenticated
  using (
    user_id = auth.uid()
    or exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr'))
  );

drop policy if exists "mva_insert_admin" on public.micro_video_assignments;
create policy "mva_insert_admin"
  on public.micro_video_assignments for insert
  to authenticated
  with check (exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')));

drop policy if exists "mva_update_admin" on public.micro_video_assignments;
create policy "mva_update_admin"
  on public.micro_video_assignments for update
  to authenticated
  using (exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')))
  with check (exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')));

drop policy if exists "mva_delete_admin" on public.micro_video_assignments;
create policy "mva_delete_admin"
  on public.micro_video_assignments for delete
  to authenticated
  using (exists (select 1 from public.users where id = auth.uid() and role in ('admin','hr')));

-- "I've finished watching": for Google Drive and other links, where watch time can't be measured.
-- Stored on the learner's own view row, which they are already allowed to update.
alter table public.micro_video_views add column if not exists finished_at timestamptz;
