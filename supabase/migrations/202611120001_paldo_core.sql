create extension if not exists pgcrypto;

do $$ begin
  create type public.material_status as enum ('uploaded', 'extracting', 'processed', 'failed', 'archived');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.recommendation_status as enum ('pending', 'accepted', 'dismissed', 'completed', 'expired');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.recommendation_type as enum ('flashcard_review', 'quiz', 'revision', 'new_material');
exception when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.materials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  storage_path text not null unique,
  original_filename text not null,
  mime_type text not null default 'application/pdf',
  file_size bigint not null check (file_size > 0),
  checksum text,
  pages integer not null default 0 check (pages >= 0),
  status public.material_status not null default 'uploaded',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create table if not exists public.material_pages (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  extracted_text text not null,
  created_at timestamptz not null default now(),
  unique (material_id, page_number)
);

create table if not exists public.material_chunks (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  page_number integer not null check (page_number > 0),
  chunk_index integer not null check (chunk_index >= 0),
  chunk_text text not null,
  token_count integer not null default 0 check (token_count >= 0),
  created_at timestamptz not null default now(),
  unique (material_id, page_number, chunk_index)
);

alter table public.material_pages add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.material_pages add column if not exists extracted_text text not null default '';
alter table public.material_chunks add column if not exists user_id uuid references auth.users(id) on delete cascade;

do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'material_pages' and column_name = 'text'
  ) then
    execute $migration$update public.material_pages set extracted_text = "text" where extracted_text = ''$migration$;
    execute 'alter table public.material_pages drop column "text"';
  end if;
  update public.material_pages p
  set user_id = m.user_id
  from public.materials m
  where p.material_id = m.id and p.user_id is null;
  update public.material_chunks c
  set user_id = m.user_id
  from public.materials m
  where c.material_id = m.id and c.user_id is null;
end $$;

alter table public.material_pages alter column user_id set not null;
alter table public.material_chunks alter column user_id set not null;

create table if not exists public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  summary_title text not null,
  summary_text text not null,
  key_points jsonb not null default '[]'::jsonb,
  citations jsonb not null default '[]'::jsonb,
  prompt_hash text,
  status text not null default 'completed' check (status in ('completed', 'failed')),
  created_at timestamptz not null default now()
);

alter table public.ai_summaries add column if not exists summary_title text;
alter table public.ai_summaries add column if not exists summary_text text;
alter table public.ai_summaries add column if not exists status text not null default 'completed';
alter table public.ai_summaries add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.ai_summaries add column if not exists material_id uuid references public.materials(id) on delete cascade;
alter table public.ai_summaries add column if not exists citations jsonb not null default '[]'::jsonb;
alter table public.ai_summaries add column if not exists key_points jsonb not null default '[]'::jsonb;

do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'ai_summaries' and column_name = 'summary_json'
  ) then
    execute $migration$
      update public.ai_summaries
      set summary_title = coalesce(summary_title, summary_json->>'title', 'Summary'),
          summary_text = coalesce(summary_text, summary_json->>'overview', summary_json::text),
          key_points = coalesce(summary_json->'key_points', '[]'::jsonb),
          citations = coalesce(summary_json->'citations', '[]'::jsonb)
      where summary_title is null or summary_text is null
    $migration$;
    alter table public.ai_summaries drop column summary_json;
  end if;
end $$;

create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  front text not null,
  back text not null,
  source_pages integer[] not null default '{}',
  difficulty integer not null default 1 check (difficulty between 1 and 5),
  created_at timestamptz not null default now()
);

alter table public.flashcards add column if not exists front text;
alter table public.flashcards add column if not exists back text;
alter table public.flashcards add column if not exists source_pages integer[] not null default '{}';
alter table public.flashcards add column if not exists difficulty integer not null default 1;
alter table public.flashcards add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.flashcards add column if not exists material_id uuid references public.materials(id) on delete cascade;

do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'flashcards' and column_name = 'prompt'
  ) then
    execute 'update public.flashcards set front = prompt where front is null';
    alter table public.flashcards drop column prompt;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'flashcards' and column_name = 'answer'
  ) then
    execute 'update public.flashcards set back = answer where back is null';
    alter table public.flashcards drop column answer;
  end if;
end $$;

alter table public.flashcards alter column front set not null;
alter table public.flashcards alter column back set not null;
alter table public.flashcards alter column user_id set not null;
alter table public.flashcards alter column material_id set not null;

create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  skill_domain text not null default 'General',
  difficulty integer not null default 1 check (difficulty between 1 and 5),
  question_count integer not null default 0 check (question_count >= 0),
  status text not null default 'ready' check (status in ('ready', 'archived')),
  created_at timestamptz not null default now()
);

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  prompt text not null,
  options jsonb not null,
  explanation text,
  source_pages integer[] not null default '{}',
  topic text not null default 'General',
  created_at timestamptz not null default now()
);

alter table public.quiz_questions add column if not exists topic text not null default 'General';
alter table public.quiz_questions add column if not exists prompt text;
alter table public.quiz_questions add column if not exists material_id uuid references public.materials(id) on delete cascade;
alter table public.quiz_questions add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.quiz_questions add column if not exists created_at timestamptz not null default now();

do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'quiz_questions' and column_name = 'question'
  ) then
    execute 'update public.quiz_questions set prompt = question where prompt is null';
    execute 'alter table public.quiz_questions drop column question';
  end if;
  update public.quiz_questions q
  set material_id = z.material_id, user_id = z.user_id
  from public.quizzes z
  where q.quiz_id = z.id and (q.material_id is null or q.user_id is null);
end $$;

alter table public.quiz_questions alter column prompt set not null;
alter table public.quiz_questions alter column material_id set not null;
alter table public.quiz_questions alter column user_id set not null;

create table if not exists public.quiz_answer_keys (
  question_id uuid primary key references public.quiz_questions(id) on delete cascade,
  correct_index integer not null check (correct_index between 0 and 3),
  created_at timestamptz not null default now()
);

do $$ begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'quiz_questions'
      and column_name = 'correct_index'
  ) then
    execute 'insert into public.quiz_answer_keys (question_id, correct_index)
      select id, correct_index from public.quiz_questions
      on conflict (question_id) do nothing';
    alter table public.quiz_questions drop column correct_index;
  end if;
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'quiz_questions'
      and column_name = 'correct_option_index'
  ) then
    execute 'insert into public.quiz_answer_keys (question_id, correct_index)
      select id, correct_option_index from public.quiz_questions
      on conflict (question_id) do nothing';
    alter table public.quiz_questions drop column correct_option_index;
  end if;
end $$;

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  score integer not null default 0 check (score >= 0),
  max_score integer not null default 0 check (max_score >= 0),
  percent numeric(5,2) not null default 0 check (percent between 0 and 100),
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  status text not null default 'in_progress' check (status in ('in_progress', 'submitted', 'graded'))
);

create table if not exists public.quiz_attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  selected_index integer check (selected_index between 0 and 3),
  is_correct boolean not null,
  created_at timestamptz not null default now(),
  unique (attempt_id, question_id)
);

create table if not exists public.topic_mastery (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete set null,
  topic text not null,
  mastery_score numeric(5,2) not null default 0 check (mastery_score between 0 and 100),
  attempts integer not null default 0 check (attempts >= 0),
  correct_answers integer not null default 0 check (correct_answers between 0 and attempts),
  last_practiced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, topic, material_id)
);

create table if not exists public.recommendations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete cascade,
  topic text not null,
  recommendation_type public.recommendation_type not null,
  recommendation_payload jsonb not null default '{}'::jsonb,
  reason_code text not null,
  status public.recommendation_status not null default 'pending',
  dismiss_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  accepted_at timestamptz,
  dismissed_at timestamptz,
  completed_at timestamptz
);

alter table public.recommendations add column if not exists material_id uuid references public.materials(id) on delete cascade;
alter table public.recommendations add column if not exists recommendation_payload jsonb not null default '{}'::jsonb;
alter table public.recommendations add column if not exists reason_code text not null default 'unspecified';
alter table public.recommendations add column if not exists status text not null default 'pending';
alter table public.recommendations add column if not exists dismiss_reason text;
alter table public.recommendations add column if not exists updated_at timestamptz not null default now();
alter table public.recommendations add column if not exists accepted_at timestamptz;
alter table public.recommendations add column if not exists dismissed_at timestamptz;
alter table public.recommendations add column if not exists completed_at timestamptz;

do $$
declare
  constraint_row record;
begin
  for constraint_row in
    select conname
    from pg_constraint
    where conrelid = 'public.recommendations'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) like '%recommendation_type%' or pg_get_constraintdef(oid) like '%status%')
  loop
    execute format('alter table public.recommendations drop constraint %I', constraint_row.conname);
  end loop;
end;
$$;

alter table public.recommendations alter column recommendation_type drop default;
alter table public.recommendations alter column recommendation_type type public.recommendation_type
  using recommendation_type::text::public.recommendation_type;
alter table public.recommendations alter column status drop default;
alter table public.recommendations alter column status type public.recommendation_status
  using status::text::public.recommendation_status;
alter table public.recommendations alter column status set default 'pending';

create table if not exists public.review_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid references public.materials(id) on delete cascade,
  resource_type text not null,
  resource_id uuid not null,
  reviewed_at timestamptz not null default now(),
  result text not null default 'unknown',
  confidence numeric(5,2) not null default 0 check (confidence between 0 and 100)
);

create table if not exists public.ai_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  material_id uuid not null references public.materials(id) on delete cascade,
  job_type text not null check (job_type in ('process_material', 'study_pack')),
  status text not null default 'queued' check (status in ('queued', 'processing', 'done', 'rate_limited', 'failed')),
  payload jsonb not null default '{}'::jsonb,
  retries integer not null default 0 check (retries >= 0),
  next_retry_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.ai_jobs add column if not exists payload jsonb not null default '{}'::jsonb;

alter table public.quiz_questions add column if not exists topic text not null default 'General';

create index if not exists materials_user_created_idx on public.materials (user_id, created_at desc);
create index if not exists material_pages_material_idx on public.material_pages (material_id, page_number);
create index if not exists material_chunks_material_idx on public.material_chunks (material_id, page_number, chunk_index);
create index if not exists flashcards_user_material_idx on public.flashcards (user_id, material_id);
create index if not exists quizzes_user_created_idx on public.quizzes (user_id, created_at desc);
create index if not exists quiz_questions_quiz_idx on public.quiz_questions (quiz_id);
create index if not exists quiz_attempts_user_submitted_idx on public.quiz_attempts (user_id, submitted_at desc);
create index if not exists recommendations_user_status_idx on public.recommendations (user_id, status, created_at desc);
create index if not exists topic_mastery_user_idx on public.topic_mastery (user_id, material_id);
create index if not exists ai_jobs_status_retry_idx on public.ai_jobs (status, next_retry_at);

create or replace function public.paldo_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
for each row execute function public.paldo_set_updated_at();

drop trigger if exists materials_set_updated_at on public.materials;
create trigger materials_set_updated_at before update on public.materials
for each row execute function public.paldo_set_updated_at();

drop trigger if exists topic_mastery_set_updated_at on public.topic_mastery;
create trigger topic_mastery_set_updated_at before update on public.topic_mastery
for each row execute function public.paldo_set_updated_at();

drop trigger if exists recommendations_set_updated_at on public.recommendations;
create trigger recommendations_set_updated_at before update on public.recommendations
for each row execute function public.paldo_set_updated_at();

drop trigger if exists ai_jobs_set_updated_at on public.ai_jobs;
create trigger ai_jobs_set_updated_at before update on public.ai_jobs
for each row execute function public.paldo_set_updated_at();

create or replace function public.paldo_handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists paldo_auth_user_created on auth.users;
create trigger paldo_auth_user_created after insert on auth.users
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
begin
  if not exists (
    select 1 from public.materials
    where id = p_material_id and user_id = p_user_id and status = 'processed'
  ) then
    raise exception 'Material is not available to this user';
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
    jsonb_array_length(p_pack #> '{quiz,questions}')
  )
  returning id into v_quiz_id;

  for v_question in
    select question_value from jsonb_array_elements(p_pack #> '{quiz,questions}') as questions(question_value)
  loop
    insert into public.quiz_questions (
      quiz_id, material_id, user_id, prompt, options, explanation, source_pages, topic
    ) values (
      v_quiz_id,
      p_material_id,
      p_user_id,
      v_question->>'prompt',
      v_question->'options',
      v_question->>'explanation',
      coalesce(array(select jsonb_array_elements_text(v_question->'source_pages')::integer), '{}'),
      coalesce(v_question->>'topic', 'General')
    )
    returning id into v_question_id;

    insert into public.quiz_answer_keys (question_id, correct_index)
    values (v_question_id, (v_question->>'correct_index')::integer);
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
    select 1 from public.quiz_questions q
    left join public.quiz_answer_keys k on k.question_id = q.id
    where q.quiz_id = v_attempt.quiz_id and k.question_id is null
  ) then
    raise exception 'Quiz answer key is incomplete';
  end if;

  if exists (
    select 1
    from jsonb_to_recordset(p_answers) as answer("questionId" uuid, "selectedIndex" integer)
    left join public.quiz_questions q
      on q.id = answer."questionId" and q.quiz_id = v_attempt.quiz_id
    where q.id is null or answer."selectedIndex" not between 0 and 3
  ) then
    raise exception 'Answers contain an invalid question or option';
  end if;

  if (select count(distinct answer->>'questionId')
      from jsonb_array_elements(p_answers) as answers(answer))
      <> v_question_count then
    raise exception 'Each quiz question must be answered exactly once';
  end if;

  insert into public.quiz_attempt_answers (
    attempt_id, question_id, user_id, selected_index, is_correct
  )
  select
    p_attempt_id,
    q.id,
    p_user_id,
    (answer->>'selectedIndex')::integer,
    (answer->>'selectedIndex')::integer = key.correct_index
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
      'correctIndex', key.correct_index,
      'selectedIndex', aa.selected_index,
      'isCorrect', aa.is_correct,
      'explanation', q.explanation
    )), '[]'::jsonb)
  ) into v_result
  from public.quiz_attempt_answers aa
  join public.quiz_questions q on q.id = aa.question_id
  join public.quiz_answer_keys key on key.question_id = q.id
  where aa.attempt_id = p_attempt_id;

  return v_result;
end;
$$;

create or replace function public.paldo_recommendation_action(p_user_id uuid, p_recommendation_id uuid, p_action text)
returns public.recommendations
language plpgsql
security definer
set search_path = public
as $$
declare
  v_recommendation public.recommendations%rowtype;
begin
  if p_action not in ('accept', 'dismiss') then raise exception 'Invalid action'; end if;

  update public.recommendations
  set status = case when p_action = 'accept' then 'accepted'::public.recommendation_status else 'dismissed'::public.recommendation_status end,
      accepted_at = case when p_action = 'accept' then now() else accepted_at end,
      dismissed_at = case when p_action = 'dismiss' then now() else dismissed_at end
  where id = p_recommendation_id and user_id = p_user_id and status = 'pending'
  returning * into v_recommendation;

  if not found then raise exception 'Recommendation not found or already handled'; end if;
  return v_recommendation;
end;
$$;

revoke all on function public.paldo_store_study_pack(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.paldo_submit_quiz(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.paldo_recommendation_action(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.paldo_store_study_pack(uuid, uuid, jsonb) to service_role;
grant execute on function public.paldo_submit_quiz(uuid, uuid, jsonb) to service_role;
grant execute on function public.paldo_recommendation_action(uuid, uuid, text) to service_role;

alter table public.profiles enable row level security;
alter table public.materials enable row level security;
alter table public.material_pages enable row level security;
alter table public.material_chunks enable row level security;
alter table public.ai_summaries enable row level security;
alter table public.flashcards enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_answer_keys enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_attempt_answers enable row level security;
alter table public.topic_mastery enable row level security;
alter table public.recommendations enable row level security;
alter table public.review_history enable row level security;
alter table public.ai_jobs enable row level security;

do $$
declare
  existing_policy record;
begin
  for existing_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = any (array[
        'profiles', 'materials', 'material_pages', 'material_chunks', 'ai_summaries',
        'flashcards', 'quizzes', 'quiz_questions', 'quiz_answer_keys',
        'quiz_attempts', 'quiz_attempt_answers', 'topic_mastery',
        'recommendations', 'review_history', 'ai_jobs'
      ])
  loop
    execute format('drop policy %I on %I.%I', existing_policy.policyname, existing_policy.schemaname, existing_policy.tablename);
  end loop;
end;
$$;

revoke all on public.profiles, public.materials, public.ai_summaries, public.flashcards,
  public.quizzes, public.quiz_questions, public.quiz_attempts, public.quiz_attempt_answers,
  public.topic_mastery, public.recommendations, public.review_history
  from anon;
revoke all on public.profiles from authenticated;
grant select, update on public.profiles to authenticated;
revoke all on public.materials from authenticated;
grant select, insert, delete on public.materials to authenticated;
revoke all on public.ai_summaries, public.flashcards, public.quizzes,
  public.quiz_questions, public.quiz_attempts, public.quiz_attempt_answers,
  public.topic_mastery, public.recommendations, public.review_history
  from authenticated;
grant select on public.ai_summaries, public.flashcards, public.quizzes,
  public.quiz_questions, public.quiz_attempts, public.quiz_attempt_answers,
  public.topic_mastery, public.recommendations, public.review_history
  to authenticated;
grant all on public.profiles, public.materials, public.material_pages, public.material_chunks,
  public.ai_summaries, public.flashcards, public.quizzes, public.quiz_questions,
  public.quiz_answer_keys, public.quiz_attempts, public.quiz_attempt_answers,
  public.topic_mastery, public.recommendations, public.review_history, public.ai_jobs
  to service_role;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles for select to authenticated using (id = (select auth.uid()));
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists materials_select_own on public.materials;
create policy materials_select_own on public.materials for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists materials_insert_own on public.materials;
create policy materials_insert_own on public.materials for insert to authenticated with check (
  user_id = (select auth.uid())
  and storage_path like user_id::text || '/' || id::text || '/%'
);
drop policy if exists materials_update_own on public.materials;
drop policy if exists materials_delete_own on public.materials;
create policy materials_delete_own on public.materials for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists ai_summaries_select_own on public.ai_summaries;
create policy ai_summaries_select_own on public.ai_summaries for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists flashcards_select_own on public.flashcards;
create policy flashcards_select_own on public.flashcards for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists quizzes_select_own on public.quizzes;
create policy quizzes_select_own on public.quizzes for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists quiz_questions_select_own on public.quiz_questions;
create policy quiz_questions_select_own on public.quiz_questions for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists quiz_attempts_select_own on public.quiz_attempts;
create policy quiz_attempts_select_own on public.quiz_attempts for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists quiz_attempt_answers_select_own on public.quiz_attempt_answers;
create policy quiz_attempt_answers_select_own on public.quiz_attempt_answers for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists topic_mastery_select_own on public.topic_mastery;
create policy topic_mastery_select_own on public.topic_mastery for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists recommendations_select_own on public.recommendations;
create policy recommendations_select_own on public.recommendations for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists review_history_select_own on public.review_history;
create policy review_history_select_own on public.review_history for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.quiz_answer_keys from anon, authenticated;
revoke all on public.material_pages, public.material_chunks, public.ai_jobs from anon, authenticated;
revoke insert, update, delete on public.ai_summaries, public.flashcards, public.quizzes,
  public.quiz_questions, public.quiz_attempts, public.quiz_attempt_answers,
  public.topic_mastery, public.recommendations, public.review_history
  from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('student-pdfs', 'student-pdfs', false, 52428800, array['application/pdf'])
on conflict (id) do update
set public = false, file_size_limit = 52428800, allowed_mime_types = array['application/pdf'];

drop policy if exists student_pdfs_select_own on storage.objects;
create policy student_pdfs_select_own on storage.objects for select to authenticated
using (bucket_id = 'student-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists student_pdfs_insert_own on storage.objects;
create policy student_pdfs_insert_own on storage.objects for insert to authenticated
with check (bucket_id = 'student-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists student_pdfs_update_own on storage.objects;
create policy student_pdfs_update_own on storage.objects for update to authenticated
using (bucket_id = 'student-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'student-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists student_pdfs_delete_own on storage.objects;
create policy student_pdfs_delete_own on storage.objects for delete to authenticated
using (bucket_id = 'student-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
