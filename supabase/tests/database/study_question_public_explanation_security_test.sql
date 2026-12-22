-- Published question explanations must never be readable from the public question row.
-- The original question-specific text remains in the administrator-protected answer table.
begin;

select plan(10);

insert into auth.users (
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
) values (
    'a1111111-1111-4111-8111-111111111111',
    'authenticated',
    'authenticated',
    'public-question-explanation-admin@example.test',
    '',
    now(),
    '{"role":"admin"}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
);

insert into auth.users (
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
) values (
    'a2222222-2222-4222-8222-222222222222',
    'authenticated',
    'authenticated',
    'public-question-explanation-student@example.test',
    '',
    now(),
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
);

insert into public.study_questions (
    discipline,
    topic,
    difficulty,
    board,
    exam_name,
    exam_year,
    prompt,
    options,
    explanation,
    source_url,
    rights_holder,
    license_status,
    published,
    origin,
    review_status,
    created_by
) values (
    'Direito',
    'Proteção de explicações',
    'Fácil',
    'Fixture',
    'ER PUBLIC QUESTION EXPLANATION SECURITY',
    2026,
    'Enunciado de teste para proteção da explicação pedagógica publicada.',
    '[{"id":"a","text":"Alternativa A"},{"id":"b","text":"Alternativa B"}]'::jsonb,
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'https://example.test/prova.pdf',
    'Conteúdo de teste',
    'public_domain',
    false,
    'manual',
    'not_required',
    'a1111111-1111-4111-8111-111111111111'
);

insert into public.study_question_answers (
    question_id,
    answer,
    explanation,
    created_by
)
select
    id,
    'a',
    'Explicação do gabarito protegida e preservada.',
    'a1111111-1111-4111-8111-111111111111'
from public.study_questions
where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

update public.study_questions
   set published = true,
       updated_at = now()
 where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

select ok(
    exists (
        select 1
          from pg_trigger trigger_row
         where trigger_row.tgrelid = 'public.study_questions'::regclass
           and trigger_row.tgname = 'study_questions_before_clear_published_explanation'
           and not trigger_row.tgisinternal
           and trigger_row.tgenabled = 'O'
    )
    and exists (
        select 1
          from pg_constraint constraint_row
         where constraint_row.conrelid = 'public.study_questions'::regclass
           and constraint_row.conname = 'study_questions_published_explanation_empty_check'
           and constraint_row.convalidated
    ),
    'the explanation-protection trigger and validated check constraint are installed'
);

set local role anon;

select is(
    (
        select explanation
          from public.study_questions
         where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
    ),
    '',
    'anonymous visitors can read the published question but not its pedagogical explanation'
);

select ok(
    not has_table_privilege(
        'anon',
        'public.study_question_answers',
        'SELECT'
    ),
    'anonymous visitors cannot read the protected answer table'
);

reset role;

set local role authenticated;
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', 'a2222222-2222-4222-8222-222222222222',
        'role', 'authenticated',
        'app_metadata', jsonb_build_object()
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    'a2222222-2222-4222-8222-222222222222',
    true
);

select is(
    (
        select explanation
          from public.study_questions
         where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
    ),
    '',
    'authenticated students also receive an empty public explanation column'
);

select is(
    (
        select count(*)
          from public.study_question_answers
         where question_id = (
             select id
               from public.study_questions
              where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
         )
    ),
    0::bigint,
    'authenticated students cannot read the protected answer or supplemental explanation'
);

reset role;

set local role authenticated;
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', 'a1111111-1111-4111-8111-111111111111',
        'role', 'authenticated',
        'app_metadata', jsonb_build_object('role', 'admin')
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    'a1111111-1111-4111-8111-111111111111',
    true
);

select is(
    (
        select question_explanation
          from public.study_question_answers
         where question_id = (
             select id
               from public.study_questions
              where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
         )
    ),
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'administrators can still retrieve the exact original question explanation'
);

select is(
    (
        select explanation
          from public.study_question_answers
         where question_id = (
             select id
               from public.study_questions
              where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
         )
    ),
    'Explicação do gabarito protegida e preservada.',
    'the answer-key explanation remains separate and unchanged'
);

select set_config(
    'editalradar.question_change_reason',
    'Atualização de teste para confirmar o armazenamento privado da explicação publicada.',
    true
);

update public.study_questions
   set explanation = 'Nova explicação pedagógica que também deve permanecer privada.',
       updated_at = now()
 where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

select is(
    (
        select explanation
          from public.study_questions
         where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
    ),
    '',
    'attempts to update a published public explanation are cleared before storage'
);

select is(
    (
        select question_explanation
          from public.study_question_answers
         where question_id = (
             select id
               from public.study_questions
              where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
         )
    ),
    'Nova explicação pedagógica que também deve permanecer privada.',
    'updated question explanations are redirected to the protected answer table'
);

reset role;

select throws_ok(
    $statement$
        insert into public.study_questions (
            discipline,
            topic,
            difficulty,
            board,
            exam_name,
            exam_year,
            prompt,
            options,
            explanation,
            source_url,
            rights_holder,
            license_status,
            published,
            origin,
            review_status,
            created_by
        ) values (
            'Direito',
            'Proteção de explicações',
            'Fácil',
            'Fixture',
            'ER PUBLIC QUESTION EXPLANATION FAIL CLOSED',
            2026,
            'Enunciado para impedir publicação sem resposta protegida.',
            '[{"id":"a","text":"Alternativa A"},{"id":"b","text":"Alternativa B"}]'::jsonb,
            'Esta explicação não pode ser descartada nem publicada.',
            'https://example.test/prova.pdf',
            'Conteúdo de teste',
            'public_domain',
            true,
            'manual',
            'not_required',
            'a1111111-1111-4111-8111-111111111111'
        )
    $statement$,
    '23514',
    'A explicação da questão precisa estar armazenada na resposta protegida antes da publicação.',
    'publishing a question with a public explanation and no protected answer fails closed'
);

select * from finish();
rollback;
