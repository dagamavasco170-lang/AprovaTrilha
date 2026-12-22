-- Published question explanations must never be readable from public question rows.
-- They remain available to administrators in a dedicated table, independent of answer rows.
begin;

select plan(13);

insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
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
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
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
    discipline, topic, difficulty, board, exam_name, exam_year,
    prompt, options, explanation, source_url, rights_holder,
    license_status, published, origin, review_status, created_by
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
    question_id, answer, explanation, created_by
)
select
    id,
    'a',
    'Explicação do gabarito protegida e preservada.',
    'a1111111-1111-4111-8111-111111111111'
from public.study_questions
where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

update public.study_questions
set
    published = true,
    updated_at = now()
where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

select ok(
    (
        select relrowsecurity
        from pg_class
        where oid = 'public.study_question_explanations'::regclass
    )
    and exists (
        select 1
        from pg_trigger as trigger_row
        where
            trigger_row.tgrelid = 'public.study_questions'::regclass
            and trigger_row.tgname
            = 'study_questions_before_clear_published_explanation'
            and not trigger_row.tgisinternal
            and trigger_row.tgenabled = 'O'
    )
    and exists (
        select 1
        from pg_constraint as constraint_row
        where
            constraint_row.conrelid = 'public.study_questions'::regclass
            and constraint_row.conname
            = 'study_questions_published_explanation_empty_check'
            and constraint_row.convalidated
    ),
    'the private table, protection trigger, and validated check constraint are installed'
);

set local role anon;

select is(
    (
        select explanation
        from public.study_questions
        where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
    ),
    '',
    'anonymous visitors can read the published question but not its explanation'
);

select ok(
    not has_table_privilege(
        'anon', 'public.study_question_explanations', 'SELECT'
    )
    and not has_table_privilege(
        'anon', 'public.study_question_answers', 'SELECT'
    ),
    'anonymous visitors cannot read either private explanation or answer tables'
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
        from public.study_question_explanations
        where question_id = (
            select id
            from public.study_questions
            where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
        )
    ),
    0::bigint,
    'authenticated students cannot read the protected question explanation'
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
    'authenticated students cannot read the protected answer or its explanation'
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
        select explanation
        from public.study_question_explanations
        where question_id = (
            select id
            from public.study_questions
            where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
        )
    ),
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'administrators can retrieve the exact original question-specific explanation'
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
set
    explanation
    = 'Nova explicação pedagógica que também deve permanecer privada.',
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
        select explanation
        from public.study_question_explanations
        where question_id = (
            select id
            from public.study_questions
            where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
        )
    ),
    'Nova explicação pedagógica que também deve permanecer privada.',
    'updated question explanations are redirected to the private table'
);

select is(
    (
        select snapshot #>> '{answer,question_explanation}'
        from public.study_question_versions
        where
            question_id = (
                select id
                from public.study_questions
                where exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY'
            )
        order by version_number desc
        limit 1
    ),
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'version history preserves the previous protected explanation before edits'
);

-- A published question can be created with an explanation even without an answer row.
insert into public.study_questions (
    discipline, topic, difficulty, board, exam_name, exam_year,
    prompt, options, explanation, source_url, rights_holder,
    license_status, published, origin, review_status, created_by
) values (
    'Direito',
    'Proteção sem gabarito',
    'Fácil',
    'Fixture',
    'ER PUBLIC QUESTION EXPLANATION WITHOUT ANSWER',
    2026,
    'Enunciado para preservar uma explicação mesmo sem resposta cadastrada.',
    '[{"id":"a","text":"Alternativa A"},{"id":"b","text":"Alternativa B"}]'::jsonb,
    'Explicação preservada sem depender da existência de gabarito.',
    'https://example.test/prova-sem-gabarito.pdf',
    'Conteúdo de teste',
    'public_domain',
    true,
    'manual',
    'not_required',
    'a1111111-1111-4111-8111-111111111111'
);

set constraints study_question_explanations_question_id_fkey immediate;

select is(
    (
        select explanation
        from public.study_question_explanations
        where question_id = (
            select id
            from public.study_questions
            where exam_name = 'ER PUBLIC QUESTION EXPLANATION WITHOUT ANSWER'
        )
    ),
    'Explicação preservada sem depender da existência de gabarito.',
    'published questions without an answer row still retain their explanation privately'
);

select ok(
    not exists (
        select 1
        from public.study_question_answers as answer_row
        inner join public.study_questions as question_row
            on answer_row.question_id = question_row.id
        where
            question_row.exam_name
            = 'ER PUBLIC QUESTION EXPLANATION WITHOUT ANSWER'
    ),
    'storing a private question explanation does not fabricate an answer or gabarito'
);

reset role;

select * from finish();
rollback;
