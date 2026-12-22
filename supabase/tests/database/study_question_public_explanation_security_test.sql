-- Published question explanations must not be publicly readable.
-- Administrators retain access in a separate table, without an answer row.
begin;

select plan(15);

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
    'Enunciado de teste para proteger a explicação pedagógica.',
    jsonb_build_array(
        jsonb_build_object('id', 'a', 'text', 'Opção A'),
        jsonb_build_object('id', 'b', 'text', 'Opção B')
    ),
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
    question_row.id as question_id,
    'a' as answer,
    'Explicação do gabarito protegida e preservada.' as explanation,
    'a1111111-1111-4111-8111-111111111111' as created_by
from public.study_questions as question_row
where
    question_row.exam_name = 'ER PUBLIC QUESTION EXPLANATION SECURITY';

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
    'private table, trigger and constraint are installed'
);

set local role anon;

select is(
    (
        select question_row.explanation
        from public.study_questions as question_row
        where
            question_row.exam_name = (
                'ER PUBLIC QUESTION EXPLANATION SECURITY'
            )
    ),
    '',
    'anonymous users cannot read the explanation'
);

select ok(
    not has_table_privilege(
        'anon', 'public.study_question_explanations', 'SELECT'
    )
    and not has_table_privilege(
        'anon', 'public.study_question_answers', 'SELECT'
    ),
    'anonymous users cannot read private tables'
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
        select question_row.explanation
        from public.study_questions as question_row
        where
            question_row.exam_name = (
                'ER PUBLIC QUESTION EXPLANATION SECURITY'
            )
    ),
    '',
    'students see an empty public explanation'
);

select is(
    (
        select count(*)
        from public.study_question_explanations as private_explanation
        where private_explanation.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION SECURITY'
                )
        )
    ),
    0::bigint,
    'students cannot read the private question explanation'
);

select is(
    (
        select count(*)
        from public.study_question_answers as answer_row
        where answer_row.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION SECURITY'
                )
        )
    ),
    0::bigint,
    'students cannot read the private answer or explanation'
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
        select private_explanation.explanation
        from public.study_question_explanations as private_explanation
        where private_explanation.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION SECURITY'
                )
        )
    ),
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'admins can read the original question explanation'
);

select is(
    (
        select answer_row.explanation
        from public.study_question_answers as answer_row
        where answer_row.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION SECURITY'
                )
        )
    ),
    'Explicação do gabarito protegida e preservada.',
    'the answer-key explanation remains unchanged'
);

select set_config(
    'editalradar.question_change_reason',
    'Teste: atualizar a explicação privada da questão publicada.',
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
    'public explanation updates are redirected to private storage'
);

select is(
    (
        select private_explanation.explanation
        from public.study_question_explanations as private_explanation
        where private_explanation.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION SECURITY'
                )
        )
    ),
    'Nova explicação pedagógica que também deve permanecer privada.',
    'updated explanations are redirected to private storage'
);

select is(
    (
        select version_row.snapshot #>> '{answer,question_explanation}'
        from public.study_question_versions as version_row
        where
            version_row.question_id = (
                select question_row.id
                from public.study_questions as question_row
                where
                    question_row.exam_name = (
                        'ER PUBLIC QUESTION EXPLANATION SECURITY'
                    )
            )
        order by version_row.version_number desc
        limit 1
    ),
    'Explicação pedagógica privada que não pode aparecer na linha pública.',
    'version history keeps the previous private explanation'
);

-- A published question without an answer must keep its explanation private.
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
    'Enunciado para preservar explicação sem resposta cadastrada.',
    jsonb_build_array(
        jsonb_build_object('id', 'a', 'text', 'Opção A'),
        jsonb_build_object('id', 'b', 'text', 'Opção B')
    ),
    'Explicação preservada sem depender da existência de gabarito.',
    'https://example.test/prova-sem-gabarito.pdf',
    'Conteúdo de teste',
    'public_domain',
    true,
    'manual',
    'not_required',
    'a1111111-1111-4111-8111-111111111111'
);

insert into public.study_questions (
    discipline, topic, difficulty, board, exam_name, exam_year,
    prompt, options, explanation, source_url, rights_holder,
    license_status, published, origin, review_status, created_by
) values (
    'Direito',
    'Explicação composta por espaços',
    'Fácil',
    'Fixture',
    'ER PUBLIC QUESTION EXPLANATION WHITESPACE',
    2026,
    'Enunciado para testar a preservação de uma explicação em branco.',
    jsonb_build_array(
        jsonb_build_object('id', 'a', 'text', 'Opção A'),
        jsonb_build_object('id', 'b', 'text', 'Opção B')
    ),
    '   ',
    'https://example.test/prova-whitespace.pdf',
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
        from public.study_questions
        where exam_name = 'ER PUBLIC QUESTION EXPLANATION WHITESPACE'
    ),
    '',
    'whitespace-only explanations are cleared from public rows'
);

select is(
    (
        select private_explanation.explanation
        from public.study_question_explanations as private_explanation
        where private_explanation.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name
                = 'ER PUBLIC QUESTION EXPLANATION WHITESPACE'
        )
    ),
    '   ',
    'whitespace-only explanations are preserved privately'
);

select is(
    (
        select private_explanation.explanation
        from public.study_question_explanations as private_explanation
        where private_explanation.question_id = (
            select question_row.id
            from public.study_questions as question_row
            where
                question_row.exam_name = (
                    'ER PUBLIC QUESTION EXPLANATION WITHOUT ANSWER'
                )
        )
    ),
    'Explicação preservada sem depender da existência de gabarito.',
    'questions without answers retain the private explanation'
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
    'no answer is fabricated for this question'
);

reset role;

select * from finish(); -- noqa: AM04
rollback;
