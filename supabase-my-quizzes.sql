-- "My 1:1 Sessions": lets each signed-in user see their own 1:1 quiz sessions.
-- Run once in the Supabase SQL Editor.
-- Employees get no access to the quiz tables themselves. This function returns only the
-- summary of their own sessions: never the questions, correct answers or marking guides.

create or replace function public.my_quiz_sessions()
returns table (
  id text, title text, status text, assigned_at timestamptz, conducted_at timestamptz,
  score integer, passing_score integer, passed boolean, feedback text
)
language sql stable security definer set search_path = public as $$
  select s.id, s.title, s.status, s.assigned_at,
         case when s.status = 'assigned' then null else s.conducted_at end,
         case when s.status = 'assigned' then null else s.score end,
         s.passing_score,
         case when s.status = 'assigned' then null else s.passed end,
         case when s.status = 'assigned' then null else s.feedback end
  from public.live_quiz_sessions s
  where s.user_id = auth.uid()
  order by coalesce(s.assigned_at, s.conducted_at) desc;
$$;

revoke all on function public.my_quiz_sessions() from public, anon;
grant execute on function public.my_quiz_sessions() to authenticated;
