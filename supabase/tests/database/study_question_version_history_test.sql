-- Published question version history: immutable pre-change snapshots and RLS.
-- This test is isolated in a transaction and never changes production data.
begin;

select plan(16);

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
    '66666666-6666-4666-8666-666666666666',
    'authenticated',
    'authenticated',
    'study-question-version-admin@example.test',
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
    created_by,
    created_at,
    updated_at
) values (
    'Direito',
    'Histórico de versões',
    'Fácil',
    'Fixture',
    'ER VERSION HISTORY fixture',
    2026,
    'Enunciado original que será preservado no histórico.',
    '["A","B"]'::jsonb,
    'Explicação original.',
    'https://example.com/version-history.pdf',
    'Conteúdo autoral de teste',
    'public_domain',
    false,
    'manual',
    'not_required',
    '66666666-6666-4666-8666-666666666666',
    '2026-12-19T12:00:00Z',
    '2026-12-19T12:00:00Z'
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
    created_by,
    created_at,
    updated_at
)
select
    discipline,
    topic,
    difficulty,
    board,
    'ER VERSION HISTORY batch' as exam_name,
    exam_year,
    prompt,
    options,
    explanation,
    source_url,
    rights_holder,
    license_status,
    false as published,
    origin,
    review_status,
    created_by,
    created_at,
    updated_at
from public.study_questions
where exam_name = 'ER VERSION HISTORY fixture';

insert into public.study_question_answers (question_id, answer, explanation)
select
    question_row.id as question_id,
    'a' as answer,
    'Gabarito original.' as explanation
from public.study_questions as question_row
where question_row.exam_name in (
    'ER VERSION HISTORY fixture',
    'ER VERSION HISTORY batch'
);

set local role authenticated;
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', '66666666-6666-4666-8666-666666666666',
        'role', 'authenticated',
        'app_metadata', jsonb_build_object('role', 'admin')
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    '66666666-6666-4666-8666-666666666666',
    true
);

-- First publication and its answer write are not a new version.
update public.study_questions
set published = true
where exam_name in (
    'ER VERSION HISTORY fixture',
    'ER VERSION HISTORY batch'
);
update public.study_question_answers
set answer = 'b', explanation = 'Gabarito definitivo na primeira publicação.'
where question_id in (
    select id from public.study_questions
    where exam_name in (
        'ER VERSION HISTORY fixture',
        'ER VERSION HISTORY batch'
    )
);
select is(
    (select count(*) from public.study_question_versions),
    0::bigint,
    'initial publication, including a batch, creates no versions'
);

-- Quarantining a published source item changes workflow state only.
update public.study_questions
set
    published = false,
    review_status = 'manual_review',
    reviewed_at = now()
where exam_name = 'ER VERSION HISTORY batch';

select is(
    (select count(*) from public.study_question_versions),
    0::bigint,
    'quarantine metadata changes do not create a question version'
);

select set_config('editalradar.question_initial_publication_ids', '[]', true);

select throws_ok(
    $$update public.study_questions
       set prompt = 'Enunciado alterado sem justificativa.'
     where exam_name = 'ER VERSION HISTORY fixture'$$,
    '22023',
    'Questões publicadas exigem justificativa entre 20 e 1000 caracteres.',
    'a published question cannot be changed without a specific reason'
);

select set_config(
    'editalradar.question_change_reason',
    'Correção documentada após conferência da fonte primária.',
    true
);

update public.study_questions
set prompt = 'Enunciado corrigido após conferência da fonte.'
where exam_name = 'ER VERSION HISTORY fixture';

-- A question and its answer changed in one transaction yield one snapshot.
update public.study_question_answers
set answer = 'a', explanation = 'Gabarito corrigido na mesma operação.'
where question_id = (
    select id from public.study_questions
    where exam_name = 'ER VERSION HISTORY fixture'
);

select is(
    (select count(*) from public.study_question_versions),
    1::bigint,
    'question and answer edits in one transaction create only one version'
);
select is(
    (select version_number from public.study_question_versions limit 1),
    1,
    'the first saved historical version is numbered one'
);
select is(
    (
        select snapshot -> 'question' ->> 'prompt'
        from public.study_question_versions
        limit 1
    ),
    'Enunciado original que será preservado no histórico.',
    'the snapshot preserves the exact question text before the edit'
);
select is(
    (
        select snapshot -> 'answer' ->> 'answer'
        from public.study_question_versions
        limit 1
    ),
    'b',
    'the snapshot preserves the answer that existed before the edit'
);
select ok(
    (
        select
            snapshot_sha256
            = encode(
                extensions.digest(
                    convert_to(snapshot::text, 'UTF8'),
                    'sha256'
                ),
                'hex'
            )
        from public.study_question_versions
        limit 1
    ),
    'the stored snapshot digest matches its exact JSONB representation'
);
select ok(
    (
        select
            actor_id = '66666666-6666-4666-8666-666666666666'::uuid
            and actor_role = 'admin'
            and change_reason
            = 'Correção documentada após conferência da fonte primária.'
        from public.study_question_versions
        limit 1
    ),
    'the historical version records the administrator and reason'
);
select ok(
    not has_table_privilege(
        'authenticated',
        'public.study_question_versions',
        'INSERT'
    ),
    'authenticated clients cannot insert or forge version history'
);

-- Non-admin authenticated users cannot inspect historical content.
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', '77777777-7777-4777-8777-777777777777',
        'role', 'authenticated',
        'app_metadata', '{}'::jsonb
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    '77777777-7777-4777-8777-777777777777',
    true
);
select is(
    (select count(*) from public.study_question_versions),
    0::bigint,
    'non-admin users cannot read historical snapshots'
);

-- Restore admin claims for the read-policy assertion.
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', '66666666-6666-4666-8666-666666666666',
        'role', 'authenticated',
        'app_metadata', jsonb_build_object('role', 'admin')
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    '66666666-6666-4666-8666-666666666666',
    true
);
select is(
    (select count(*) from public.study_question_versions),
    1::bigint,
    'administrators can inspect historical snapshots'
);
select throws_ok(
    format(
        'delete from public.study_questions where exam_name = %L',
        'ER VERSION HISTORY fixture'
    ),
    '55000',
    'Questões publicadas não podem ser excluídas diretamente.',
    'published question cannot be deleted and recreated'
);

reset role;

select throws_ok(
    format(
        'update study_question_versions set change_reason = %L '
        || 'where question_id = %s',
        'Tentativa de alterar o histórico.',
        (
            select id from public.study_questions
            where exam_name = 'ER VERSION HISTORY fixture'
        )
    ),
    '55000',
    'O histórico de versões de questões é imutável.',
    'historical snapshots cannot be updated'
);
select throws_ok(
    format(
        'delete from public.study_question_versions where question_id = %s',
        (
            select id from public.study_questions
            where exam_name = 'ER VERSION HISTORY fixture'
        )
    ),
    '55000',
    'O histórico de versões de questões é imutável.',
    'historical snapshots cannot be deleted'
);

-- Unpublished drafts remain editable without generating published history.
select set_config('editalradar.question_change_reason', '', true);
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
    'Histórico de versões',
    'Fácil',
    'Fixture',
    'ER VERSION HISTORY draft',
    2026,
    'Enunciado de rascunho que continua editável.',
    '["A","B"]'::jsonb,
    'Explicação do rascunho.',
    'https://example.com/version-history-draft.pdf',
    'Conteúdo autoral de teste',
    'public_domain',
    false,
    'manual',
    'not_required',
    '66666666-6666-4666-8666-666666666666'
);
update public.study_questions
set prompt = 'Rascunho editado sem gerar uma versão publicada.'
where exam_name = 'ER VERSION HISTORY draft';
select is(
    (
        select count(*)
        from public.study_question_versions as version_row
        inner join public.study_questions as question_row
            on version_row.question_id = question_row.id
        where question_row.exam_name = 'ER VERSION HISTORY draft'
    ),
    0::bigint,
    'editing an unpublished draft does not create a published version'
);

select finish() as test_results;
rollback;
