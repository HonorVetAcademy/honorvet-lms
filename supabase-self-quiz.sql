-- Lets employees take their assigned 1:1 quizzes themselves. Run once in the Supabase SQL Editor,
-- after supabase-my-quizzes.sql and supabase-live-quiz-timer.sql.
--   * Employees still have no access to the quiz tables. They only get question text and options,
--     never the correct answers or marking guides.
--   * Multiple choice is scored here, in the database. A quiz with written answers waits
--     for a trainer to mark it.
--   * One attempt. The timer starts when they press Start and keeps running.

alter table public.live_quiz_sessions
  add column if not exists started_at   timestamptz,
  add column if not exists submitted_at timestamptz,
  add column if not exists assigned_by  uuid references public.users(id) on delete set null;
alter table public.live_quiz_sessions alter column assigned_by set default auth.uid();

create or replace function public.start_my_quiz(p_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.live_quiz_sessions;
  z public.live_quizzes;
  qs jsonb;
  limit_sec integer;
begin
  select * into s from public.live_quiz_sessions where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'This quiz is not assigned to you'; end if;
  if s.status <> 'assigned' then raise exception 'This quiz has already been submitted'; end if;

  select * into z from public.live_quizzes where id = s.quiz_id;
  if not found then raise exception 'This quiz no longer exists'; end if;

  -- keep a copy of the questions as they were when the employee started
  qs := coalesce(case when s.started_at is null then null else s.questions end, z.questions);
  update public.live_quiz_sessions
     set questions = qs, started_at = coalesce(started_at, now())
   where id = p_id
  returning * into s;

  limit_sec := round(coalesce(z.minutes_per_question, 0) * 60 * jsonb_array_length(qs));

  return jsonb_build_object(
    'title', s.title,
    'passing_score', s.passing_score,
    'seconds_left', case when limit_sec > 0
                    then greatest(0, limit_sec - extract(epoch from now() - s.started_at)::integer) end,
    'questions', (select jsonb_agg(jsonb_build_object('text', e.q->>'text', 'type', e.q->>'type', 'options', e.q->'options') order by e.ord)
                  from jsonb_array_elements(qs) with ordinality as e(q, ord))
  );
end $$;

create or replace function public.submit_my_quiz(p_id text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.live_quiz_sessions;
  q jsonb;
  a jsonb;
  clean jsonb := '[]'::jsonb;
  picked jsonb;
  answer_key jsonb;
  n integer;
  right_n integer := 0;
  written integer := 0;
  v_score integer;
  who text;
begin
  select * into s from public.live_quiz_sessions where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'This quiz is not assigned to you'; end if;
  if s.status <> 'assigned' then raise exception 'This quiz has already been submitted'; end if;
  if s.started_at is null or s.questions is null then raise exception 'Start the quiz before submitting'; end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'Invalid answers'; end if;

  n := jsonb_array_length(s.questions);
  for i in 0 .. n - 1 loop
    q := s.questions -> i;
    a := p_answers -> i;
    if q->>'type' = 'text' then
      written := written + 1;
      clean := clean || jsonb_build_array(jsonb_build_object(
        'text', left(coalesce(case when jsonb_typeof(a) = 'object' then a->>'text' end, ''), 4000), 'ok', null));
    else
      select coalesce(jsonb_agg(distinct e.v::integer order by e.v::integer), '[]'::jsonb) into picked
        from jsonb_array_elements_text(case when jsonb_typeof(a) = 'array' then a else '[]'::jsonb end) as e(v)
       where e.v ~ '^[0-9]{1,3}$';
      select coalesce(jsonb_agg(distinct e.v::integer order by e.v::integer), '[]'::jsonb) into answer_key
        from jsonb_array_elements_text(q->'correct') as e(v);
      clean := clean || jsonb_build_array(picked);
      if picked = answer_key then right_n := right_n + 1; end if;
    end if;
  end loop;

  if written = 0 then v_score := round(right_n * 100.0 / n); end if;

  update public.live_quiz_sessions set
    status        = case when written = 0 then 'completed' else 'submitted' end,
    answers       = clean,
    total         = n,
    correct_count = case when written = 0 then right_n end,
    score         = v_score,
    passed        = case when written = 0 then v_score >= s.passing_score end,
    submitted_at  = now(),
    conducted_at  = now()
  where id = p_id;

  -- tell whoever assigned it (or all admins and HR for older assignments)
  select coalesce(name, email) into who from public.users where id = auth.uid();
  insert into public.notifications (user_id, type, title, body)
  select u.id, 'quiz_submitted', '1:1 quiz submitted: ' || s.title,
         who || case when written = 0 then ' scored ' || v_score || '%.' else ' is waiting for you to mark the written answers.' end
    from public.users u
   where u.id = s.assigned_by or (s.assigned_by is null and u.role in ('admin','hr'));

  return jsonb_build_object('status', case when written = 0 then 'completed' else 'submitted' end, 'score', v_score);
end $$;

revoke all on function public.start_my_quiz(text) from public, anon;
revoke all on function public.submit_my_quiz(text, jsonb) from public, anon;
grant execute on function public.start_my_quiz(text) to authenticated;
grant execute on function public.submit_my_quiz(text, jsonb) to authenticated;
