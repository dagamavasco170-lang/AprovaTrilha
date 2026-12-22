-- Keep pedagogical explanations out of publicly readable question rows.
-- Preserve the existing question-specific text in the admin-protected answer table.

alter table public.study_question_answers
  add column question_explanation text not null default ''
  check (char_length(question_explanation) <= 5000);

comment on column public.study_question_answers.question_explanation is
  'Supplemental question-specific explanation migrated from study_questions.explanation; protected by this table''s administrator-only RLS policy.';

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
      -- Also preserve the pre-migration value while the backfill clears it.
      v_question_explanation := old.explanation;
    end if;

    if v_question_explanation is not null then
      update public.study_question_answers
         set question_explanation = v_question_explanation,
             updated_at = now()
       where question_id = new.id
         and question_explanation is distinct from v_question_explanation;

      if not exists (
        select 1
          from public.study_question_answers
         where question_id = new.id
      ) then
        raise exception
          'A explicação da questão precisa estar armazenada na resposta protegida antes da publicação.'
          using errcode = '23514';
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
  'Copies question-specific explanation to the protected answer row and clears the public question column before publication.';

-- Fail closed rather than discarding text if a published row has no protected
-- answer record to receive its existing explanation.
do $preflight$
declare
  v_missing_answer_count integer;
begin
  select count(*)::integer
    into v_missing_answer_count
    from public.study_questions question_row
   where question_row.published is true
     and char_length(btrim(coalesce(question_row.explanation, ''))) > 0
     and not exists (
       select 1
         from public.study_question_answers answer_row
        where answer_row.question_id = question_row.id
     );

  if v_missing_answer_count > 0 then
    raise exception
      'A migração foi cancelada: % questão(ões) publicada(s) com explicação não possuem registro de resposta protegida.',
      v_missing_answer_count;
  end if;
end;
$preflight$;

select set_config(
  'editalradar.question_change_reason',
  'Segurança: mover a explicação pedagógica duplicada da linha pública para study_question_answers.question_explanation, preservando o texto original, o gabarito e as alternativas.',
  true
);

-- The trigger records a version snapshot before clearing each published row.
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
  'Published question rows cannot retain a readable explanation; the original text is stored in the protected study_question_answers table.';
