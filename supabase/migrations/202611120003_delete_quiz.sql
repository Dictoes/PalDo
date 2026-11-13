create or replace function public.paldo_delete_quiz(p_user_id uuid, p_quiz_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_material_id uuid;
begin
  select material_id into v_material_id
  from public.quizzes
  where id = p_quiz_id and user_id = p_user_id
  for update;

  if not found then
    return false;
  end if;

  delete from public.quizzes
  where id = p_quiz_id and user_id = p_user_id;

  delete from public.topic_mastery
  where user_id = p_user_id and material_id = v_material_id;

  insert into public.topic_mastery (
    user_id, material_id, topic, attempts, correct_answers, mastery_score, last_practiced_at
  )
  select
    p_user_id,
    v_material_id,
    q.topic,
    count(*)::integer,
    count(*) filter (where answer.is_correct)::integer,
    round(((count(*) filter (where answer.is_correct))::numeric * 100 / count(*)), 2),
    max(attempt.submitted_at)
  from public.quiz_attempt_answers answer
  join public.quiz_attempts attempt on attempt.id = answer.attempt_id
  join public.quizzes quiz on quiz.id = attempt.quiz_id
  join public.quiz_questions q on q.id = answer.question_id
  where attempt.user_id = p_user_id
    and quiz.user_id = p_user_id
    and quiz.material_id = v_material_id
    and attempt.status in ('submitted', 'graded')
  group by q.topic;

  return true;
end;
$$;

revoke all on function public.paldo_delete_quiz(uuid, uuid) from public, anon, authenticated;
grant execute on function public.paldo_delete_quiz(uuid, uuid) to service_role;
