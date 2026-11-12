alter table public.quiz_questions
  add column if not exists question_type text not null default 'multiple_choice';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.quiz_questions'::regclass
      and conname = 'quiz_questions_question_type_check'
  ) then
    alter table public.quiz_questions
      add constraint quiz_questions_question_type_check
      check (question_type in ('multiple_choice', 'identification', 'enumeration', 'true_false'));
  end if;
end;
$$;

alter table public.quiz_answer_keys
  alter column correct_index drop not null,
  add column if not exists accepted_answers text[] not null default '{}';

alter table public.quiz_attempt_answers
  add column if not exists selected_text text;

create or replace function public.paldo_normalize_quiz_answer(p_answer text)
returns text
language sql
immutable
set search_path = public
as $$
  select regexp_replace(lower(btrim(coalesce(p_answer, ''))), '[[:space:][:punct:]]+', ' ', 'g');
$$;

create or replace function public.paldo_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do update
  set email = excluded.email,
      full_name = excluded.full_name;
  return new;
end;
$$;

drop trigger if exists paldo_auth_user_updated on auth.users;
create trigger paldo_auth_user_updated
after update of email, raw_user_meta_data on auth.users
for each row execute function public.paldo_handle_new_user();

create or replace function public.paldo_store_study_pack(p_user_id uuid, p_material_id uuid, p_pack jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quiz_id uuid;
  v_question jsonb;
  v_question_id uuid;
  v_question_type text;
  v_question_count integer;
begin
  if not exists (
    select 1 from public.materials
    where id = p_material_id and user_id = p_user_id and status = 'processed'
  ) then
    raise exception 'Material is not available to this user';
  end if;

  v_question_count := jsonb_array_length(p_pack #> '{quiz,questions}');
  if v_question_count < 10 or v_question_count > 30 then
    raise exception 'Quiz question count must be between 10 and 30';
  end if;

  insert into public.ai_summaries (
    material_id, user_id, summary_title, summary_text, key_points, citations, status
  ) values (
    p_material_id,
    p_user_id,
    p_pack #>> '{summary,title}',
    p_pack #>> '{summary,overview}',
    coalesce(p_pack #> '{summary,key_points}', '[]'::jsonb),
    coalesce(p_pack #> '{summary,citations}', '[]'::jsonb),
    'completed'
  );

  insert into public.flashcards (material_id, user_id, front, back, source_pages, difficulty)
  select
    p_material_id,
    p_user_id,
    item->>'front',
    item->>'back',
    coalesce(array(select jsonb_array_elements_text(item->'source_pages')::integer), '{}'),
    coalesce((item->>'difficulty')::integer, 1)
  from jsonb_array_elements(p_pack->'flashcards') as cards(item);

  insert into public.quizzes (material_id, user_id, title, skill_domain, difficulty, question_count)
  values (
    p_material_id,
    p_user_id,
    p_pack #>> '{quiz,title}',
    coalesce(p_pack #>> '{quiz,topic}', 'General'),
    coalesce((p_pack #>> '{quiz,difficulty}')::integer, 2),
    v_question_count
  )
  returning id into v_quiz_id;

  for v_question in
    select question_value from jsonb_array_elements(p_pack #> '{quiz,questions}') as questions(question_value)
  loop
    v_question_type := v_question->>'question_type';
    if v_question_type not in ('multiple_choice', 'identification', 'enumeration', 'true_false') then
      raise exception 'Unsupported quiz question type';
    end if;

    insert into public.quiz_questions (
      quiz_id, material_id, user_id, prompt, options, explanation, source_pages, topic, question_type
    ) values (
      v_quiz_id,
      p_material_id,
      p_user_id,
      v_question->>'prompt',
      coalesce(v_question->'options', '[]'::jsonb),
      v_question->>'explanation',
      coalesce(array(select jsonb_array_elements_text(v_question->'source_pages')::integer), '{}'),
      coalesce(v_question->>'topic', 'General'),
      v_question_type
    )
    returning id into v_question_id;

    insert into public.quiz_answer_keys (question_id, correct_index, accepted_answers)
    values (
      v_question_id,
      nullif(v_question->>'correct_index', '')::integer,
      coalesce(array(select jsonb_array_elements_text(v_question->'accepted_answers')), '{}')
    );
  end loop;

  return v_quiz_id;
end;
$$;

create or replace function public.paldo_submit_quiz(p_user_id uuid, p_attempt_id uuid, p_answers jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt public.quiz_attempts%rowtype;
  v_question_count integer;
  v_answer_count integer;
  v_score integer;
  v_percent numeric(5,2);
  v_result jsonb;
  v_topic record;
  v_accuracy numeric(5,2);
  v_recommendation public.recommendation_type;
  v_reason text;
begin
  select * into v_attempt
  from public.quiz_attempts
  where id = p_attempt_id and user_id = p_user_id and status = 'in_progress'
  for update;
  if not found then raise exception 'Attempt not found or already submitted'; end if;

  select count(*) into v_question_count
  from public.quiz_questions where quiz_id = v_attempt.quiz_id;
  select count(*) into v_answer_count from jsonb_array_elements(p_answers) as answers(answer);
  if v_question_count = 0 or v_answer_count <> v_question_count then
    raise exception 'Answer count does not match the quiz';
  end if;

  if exists (
    select 1
    from public.quiz_questions q
    left join public.quiz_answer_keys k on k.question_id = q.id
    where q.quiz_id = v_attempt.quiz_id
      and (
        k.question_id is null
        or (q.question_type in ('multiple_choice', 'true_false')
          and (k.correct_index is null or k.correct_index >= jsonb_array_length(q.options)))
        or (q.question_type in ('identification', 'enumeration')
          and cardinality(k.accepted_answers) = 0)
      )
  ) then
    raise exception 'Quiz answer key is incomplete';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_answers) as answer("questionId" uuid, "selectedIndex" integer, "answerText" text)
    left join public.quiz_questions q
      on q.id = answer."questionId" and q.quiz_id = v_attempt.quiz_id
    where q.id is null
      or (
        q.question_type in ('multiple_choice', 'true_false')
        and (answer."selectedIndex" is null
          or answer."selectedIndex" < 0
          or answer."selectedIndex" >= jsonb_array_length(q.options)
          or answer."answerText" is not null)
      )
      or (
        q.question_type in ('identification', 'enumeration')
        and (answer."selectedIndex" is not null or nullif(btrim(answer."answerText"), '') is null)
      )
  ) then
    raise exception 'Answers contain an invalid question or response';
  end if;

  if (select count(distinct answer->>'questionId')
      from jsonb_array_elements(p_answers) as answers(answer))
      <> v_question_count then
    raise exception 'Each quiz question must be answered exactly once';
  end if;

  insert into public.quiz_attempt_answers (
    attempt_id, question_id, user_id, selected_index, selected_text, is_correct
  )
  select
    p_attempt_id,
    q.id,
    p_user_id,
    case when q.question_type in ('multiple_choice', 'true_false')
      then (answer->>'selectedIndex')::integer else null end,
    case when q.question_type in ('identification', 'enumeration')
      then answer->>'answerText' else null end,
    case
      when q.question_type in ('multiple_choice', 'true_false')
        then (answer->>'selectedIndex')::integer = key.correct_index
      when q.question_type = 'identification'
        then exists (
          select 1 from unnest(key.accepted_answers) as accepted(value)
          where public.paldo_normalize_quiz_answer(accepted.value)
            = public.paldo_normalize_quiz_answer(answer->>'answerText')
        )
      when q.question_type = 'enumeration'
        then array(
          select distinct public.paldo_normalize_quiz_answer(entered.value)
          from regexp_split_to_table(answer->>'answerText', E'[\n;]+') as entered(value)
          where public.paldo_normalize_quiz_answer(entered.value) <> ''
          order by 1
        ) = array(
          select distinct public.paldo_normalize_quiz_answer(accepted.value)
          from unnest(key.accepted_answers) as accepted(value)
          where public.paldo_normalize_quiz_answer(accepted.value) <> ''
          order by 1
        )
      else false
    end
  from jsonb_array_elements(p_answers) as answers(answer)
  join public.quiz_questions q
    on q.id = (answer->>'questionId')::uuid and q.quiz_id = v_attempt.quiz_id
  join public.quiz_answer_keys key on key.question_id = q.id;

  select count(*) filter (where is_correct) into v_score
  from public.quiz_attempt_answers
  where attempt_id = p_attempt_id;
  v_percent := round((v_score::numeric / v_question_count) * 100, 2);

  update public.quiz_attempts
  set score = v_score,
      max_score = v_question_count,
      percent = v_percent,
      submitted_at = now(),
      status = 'submitted'
  where id = p_attempt_id;

  for v_topic in
    select q.topic,
      count(*)::integer as topic_total,
      count(*) filter (where aa.is_correct)::integer as topic_correct
    from public.quiz_attempt_answers aa
    join public.quiz_questions q on q.id = aa.question_id
    where aa.attempt_id = p_attempt_id
    group by q.topic
  loop
    insert into public.topic_mastery (
      user_id, material_id, topic, attempts, correct_answers, mastery_score, last_practiced_at
    ) values (
      p_user_id, (select material_id from public.quizzes where id = v_attempt.quiz_id),
      v_topic.topic, v_topic.topic_total, v_topic.topic_correct,
      round((v_topic.topic_correct::numeric / v_topic.topic_total) * 100, 2), now()
    )
    on conflict (user_id, topic, material_id) do update
    set attempts = public.topic_mastery.attempts + excluded.attempts,
        correct_answers = public.topic_mastery.correct_answers + excluded.correct_answers,
        mastery_score = round(
          ((public.topic_mastery.correct_answers + excluded.correct_answers)::numeric /
            (public.topic_mastery.attempts + excluded.attempts)) * 100, 2
        ),
        last_practiced_at = now(),
        updated_at = now();

    select mastery_score into v_accuracy from public.topic_mastery
    where user_id = p_user_id
      and topic = v_topic.topic
      and material_id = (select material_id from public.quizzes where id = v_attempt.quiz_id);

    update public.recommendations
    set status = 'completed',
        completed_at = now()
    where user_id = p_user_id
      and material_id = (select material_id from public.quizzes where id = v_attempt.quiz_id)
      and topic = v_topic.topic
      and status = 'accepted';

    v_recommendation := null;
    if v_accuracy <= 55 and (
      select attempts from public.topic_mastery
      where user_id = p_user_id and topic = v_topic.topic
        and material_id = (select material_id from public.quizzes where id = v_attempt.quiz_id)
    ) >= 3 then
      v_recommendation := 'flashcard_review';
      v_reason := 'topic_accuracy_low';
    elsif v_accuracy < 80 then
      v_recommendation := 'quiz';
      v_reason := 'topic_needs_practice';
    elsif v_accuracy >= 80 then
      v_recommendation := 'revision';
      v_reason := 'spaced_review';
    end if;

    if v_recommendation is not null and not exists (
      select 1 from public.recommendations
      where user_id = p_user_id and topic = v_topic.topic
        and status = 'pending' and created_at > now() - interval '7 days'
    ) then
      insert into public.recommendations (
        user_id, material_id, topic, recommendation_type, reason_code, recommendation_payload
      ) values (
        p_user_id,
        (select material_id from public.quizzes where id = v_attempt.quiz_id),
        v_topic.topic,
        v_recommendation,
        v_reason,
        jsonb_build_object('title', initcap(replace(v_recommendation::text, '_', ' ')) || ': ' || v_topic.topic)
      );
    end if;
  end loop;

  select jsonb_build_object(
    'score', v_score,
    'totalQuestions', v_question_count,
    'percent', v_percent,
    'answers', coalesce(jsonb_agg(jsonb_build_object(
      'questionId', q.id,
      'questionType', q.question_type,
      'correctIndex', key.correct_index,
      'selectedIndex', aa.selected_index,
      'selectedAnswer', coalesce(q.options->>aa.selected_index, aa.selected_text),
      'correctAnswer', case
        when q.question_type in ('multiple_choice', 'true_false') then q.options->>key.correct_index
        else array_to_string(key.accepted_answers, E'\n')
      end,
      'isCorrect', aa.is_correct,
      'explanation', q.explanation
    ) order by q.created_at), '[]'::jsonb)
  ) into v_result
  from public.quiz_attempt_answers aa
  join public.quiz_questions q on q.id = aa.question_id
  join public.quiz_answer_keys key on key.question_id = q.id
  where aa.attempt_id = p_attempt_id;

  return v_result;
end;
$$;

revoke all on function public.paldo_normalize_quiz_answer(text) from public, anon, authenticated;
revoke all on function public.paldo_store_study_pack(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.paldo_submit_quiz(uuid, uuid, jsonb) from public, anon, authenticated;
grant execute on function public.paldo_store_study_pack(uuid, uuid, jsonb) to service_role;
grant execute on function public.paldo_submit_quiz(uuid, uuid, jsonb) to service_role;
