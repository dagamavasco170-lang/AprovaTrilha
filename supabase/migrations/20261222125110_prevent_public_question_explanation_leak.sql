-- Keep question explanations private from public Data API reads.
-- The administrative review path remains protected by RLS and append-only history.
-- Store them independently from the answer key, including questions without answers.

create table if not exists public.study_question_explanations (
    question_id bigint primary key,
    explanation text not null default ''
        check (char_length(explanation) <= 5000),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint study_question_explanations_question_id_fkey
        foreign key (question_id)
        references public.study_questions(id)
        on delete cascade
        deferrable initially deferred
);

comment on table public.study_question_explanations is
    'Private pedagogical explanations for study questions; never exposed to anonymous or non-admin users.';

alter table public.study_question_explanations enable row level security;

revoke all on public.study_question_explanations
    from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.study_question_explanations
    to authenticated, service_role;

drop policy if exists study_question_explanations_admin_manage
    on public.study_question_explanations;
create policy study_question_explanations_admin_manage
    on public.study_question_explanations
    for all
    to authenticated
    using (
        coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
    )
    with check (
        coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
    );

create or replace function public.capture_published_study_question_explanation_version()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, extensions
as $function$
declare
  v_question_id bigint;
  v_question_snapshot jsonb;
  v_answer_snapshot jsonb;
  v_question_published boolean;
  v_previous_explanation text;
begin
  if tg_op = 'DELETE' then
    v_question_id := old.question_id;
    v_previous_explanation := old.explanation;
  elsif tg_op = 'UPDATE' then
    v_question_id := new.question_id;
    v_previous_explanation := old.explanation;
    if old.explanation is not distinct from new.explanation then
      return new;
    end if;
  else
    v_question_id := new.question_id;
    v_previous_explanation := null;
  end if;

  if pg_catalog.pg_trigger_depth() = 1 then
    select pg_catalog.to_jsonb(question_row), question_row.published
      into v_question_snapshot, v_question_published
      from public.study_questions question_row
     where question_row.id = v_question_id
     for update;
  else
    -- A question-row trigger already holds this row lock in nested calls.
    select pg_catalog.to_jsonb(question_row), question_row.published
      into v_question_snapshot, v_question_published
      from public.study_questions question_row
     where question_row.id = v_question_id;
  end if;

  if not found or v_question_published is not true then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  select pg_catalog.to_jsonb(answer_row)
    into v_answer_snapshot
    from public.study_question_answers answer_row
   where answer_row.question_id = v_question_id;

  v_answer_snapshot := coalesce(v_answer_snapshot, '{}'::jsonb)
    || pg_catalog.jsonb_build_object(
      'question_explanation',
      v_previous_explanation
    );

  perform public.capture_study_question_version(
    v_question_id,
    v_question_snapshot,
    v_answer_snapshot,
    'study_questions'
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$function$;

revoke all on function public.capture_published_study_question_explanation_version()
    from public, anon, authenticated, service_role;

drop trigger if exists study_question_explanations_capture_published_version
    on public.study_question_explanations;
create trigger study_question_explanations_capture_published_version
before insert or update or delete
on public.study_question_explanations
for each row
execute function public.capture_published_study_question_explanation_version();

create or replace function public.store_published_question_explanation_privately()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog
as $function$
declare
  v_question_explanation text;
begin
  if new.published is true then
    if new.explanation is not null
       and char_length(btrim(new.explanation)) > 0 then
      v_question_explanation := new.explanation;
    elsif tg_op = 'UPDATE'
       and old.explanation is not null
       and char_length(btrim(old.explanation)) > 0 then
      -- Preserve the old text while the backfill clears the public column.
      v_question_explanation := old.explanation;
    end if;

    if v_question_explanation is not null then
      update public.study_question_explanations
         set explanation = v_question_explanation,
             updated_at = now()
       where question_id = new.id
         and explanation is distinct from v_question_explanation;

      if not found and not exists (
        select 1
          from public.study_question_explanations
         where question_id = new.id
      ) then
        insert into public.study_question_explanations (
            question_id, explanation
        ) values (
            new.id, v_question_explanation
        );
      end if;
    end if;

    new.explanation := '';
  end if;

  return new;
end;
$function$;

revoke all on function public.store_published_question_explanation_privately()
    from public, anon, authenticated, service_role;

drop trigger if exists study_questions_before_clear_published_explanation
    on public.study_questions;
create trigger study_questions_before_clear_published_explanation
before insert or update of published, explanation
on public.study_questions
for each row
execute function public.store_published_question_explanation_privately();

comment on trigger study_questions_before_clear_published_explanation
    on public.study_questions is
    'Copies question-specific explanation to a private table and clears the public question row before publication.';

select set_config(
    'editalradar.question_change_reason',
    'Segurança: mover a explicação pedagógica duplicada da linha pública para study_question_explanations, preservando o texto original, o gabarito e as alternativas.',
    true
);

-- The trigger writes the exact previous text to the protected table before
-- clearing it. The question-version trigger captures the original row once.
update public.study_questions
   set explanation = '',
       updated_at = now()
 where published is true
   and char_length(btrim(coalesce(explanation, ''))) > 0;

alter table public.study_questions
    add constraint study_questions_published_explanation_empty_check
    check (
        published is not true
        or coalesce(explanation, '') = ''
    );

comment on constraint study_questions_published_explanation_empty_check
    on public.study_questions is
    'Published question rows cannot retain a readable explanation; their original text is stored in study_question_explanations under admin-only RLS.';
