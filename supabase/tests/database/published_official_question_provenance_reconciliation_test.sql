-- An existing published official question can be reconciled only by an admin,
-- requires verified document hashes and a matching stored answer. All writes roll back.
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
    '88888888-8888-4888-8888-888888888888',
    'authenticated',
    'authenticated',
    'official-provenance-reconciliation-admin@example.test',
    '',
    now(),
    '{}'::jsonb,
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
    '99999999-9999-4999-8999-999999999999',
    'authenticated',
    'authenticated',
    'official-provenance-reconciliation-student@example.test',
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
    rights_basis,
    source_document_sha256,
    source_page,
    source_question_number,
    source_fingerprint
) values (
    'Ciências Forenses',
    'Perícia médico-legal',
    'Avançada',
    'FGV',
    'ER PCPR published orphan reconciliation fixture',
    2026,
    'Enunciado oficial de fixture usado para testar a reconciliação ' ||
        'da proveniência sem alterar o conteúdo publicado.',
    '[
    {"id":"a","text":"Alternativa A de teste."},
    {"id":"b","text":"Alternativa B de teste."},
    {"id":"c","text":"Alternativa C de teste."},
    {"id":"d","text":"Alternativa D de teste."},
    {"id":"e","text":"Alternativa E de teste."}
  ]'::jsonb,
    'Explicação original que precisa permanecer idêntica após reconciliar ' ||
        'a proveniência.',
    'https://conhecimento.fgv.br/sites/default/files/concursos/' ||
        'fixture-prova.pdf',
    'FGV',
    'official_publication',
    true,
    'exam_import',
    'admin_approved',
    'official_publication',
    encode(
        extensions.digest('ER PCPR reconciliation proof PDF', 'sha256'), 'hex'
    ),
    30,
    100,
    null
);

insert into public.study_question_answers (question_id, answer, explanation)
select
    id as question_id,
    'd' as answer,
    'Justificativa original do gabarito oficial, preservada pela reconciliação.' as explanation
from public.study_questions
where exam_name = 'ER PCPR published orphan reconciliation fixture';

create temporary table _reconciliation_original on commit drop as
select
    question_row.id,
    question_row.prompt,
    question_row.options,
    question_row.explanation,
    question_row.published,
    answer_row.answer,
    answer_row.explanation as answer_explanation
from public.study_questions as question_row
inner join public.study_question_answers as answer_row
    on question_row.id = answer_row.question_id
where
    question_row.exam_name = 'ER PCPR published orphan reconciliation fixture';

grant select on _reconciliation_original to authenticated;

-- A signed-in non-admin is explicitly denied by the function, even when the
-- question itself is publicly readable.
set local role authenticated;
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', '99999999-9999-4999-8999-999999999999',
        'role', 'authenticated',
        'app_metadata', '{}'::jsonb
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    '99999999-9999-4999-8999-999999999999',
    true
);

select throws_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      (select source_document_sha256 from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'd',
      'Revisão manual de fixture com mais de oitenta caracteres para conferir a autorização.',
      true
    )
  $sql$,
    '42501',
    'Apenas administradores podem reconciliar a proveniência ' ||
        'de questões oficiais.',
    'non-admin users cannot reconcile published official questions'
);

reset role;
set local role authenticated;
select set_config(
    'request.jwt.claims',
    jsonb_build_object(
        'sub', '88888888-8888-4888-8888-888888888888',
        'role', 'authenticated',
        'app_metadata', jsonb_build_object('role', 'admin')
    )::text,
    true
);
select set_config(
    'request.jwt.claim.sub',
    '88888888-8888-4888-8888-888888888888',
    true
);

select throws_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      (select source_document_sha256 from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'd',
      'Revisão manual de fixture com mais de oitenta caracteres para conferir a autorização.',
      false
    )
  $sql$,
    '22023',
    'A conferência humana do PDF, do gabarito definitivo e dos direitos ' ||
        'precisa ser confirmada.',
    'reconciliation requires an explicit human confirmation'
);

select throws_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      repeat('0', 64),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'd',
      'Revisão manual de fixture com mais de oitenta caracteres para conferir a autorização.',
      true
    )
  $sql$,
    '23514',
    'A questão armazenada não possui conteúdo, localização ou hash ' ||
        'de prova suficientes para reconciliação.',
    'the uploaded exam PDF must match the stored source SHA-256'
);

select throws_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      (select source_document_sha256 from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'a',
      'Revisão manual de fixture com mais de oitenta caracteres para conferir a autorização.',
      true
    )
  $sql$,
    '23514',
    'A resposta escolhida não corresponde ao gabarito armazenado ' ||
        'ou às alternativas da questão.',
    'the selected answer must match both the stored answer and an option'
);

select lives_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      (select source_document_sha256 from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'd',
      'Conferi o PDF oficial e a paginação; a questão 100 corresponde literalmente ao enunciado e às cinco alternativas armazenadas. Comparei o tipo do caderno e o gabarito definitivo vigente, que indica a alternativa D. Confirmei o domínio oficial e registrei o fundamento de direitos aplicável.',
      true
    )
  $sql$,
    'admin can atomically link a reviewed manifest to an existing ' ||
        'published question'
);

select is(
    (
        select count(*)
        from public.study_exam_question_imports as import_row
        inner join public.study_questions as question_row
            on import_row.published_question_id = question_row.id
        where
            question_row.exam_name
            = 'ER PCPR published orphan reconciliation fixture'
            and import_row.status = 'published'
            and import_row.rights_review_status = 'accepted'
            and import_row.reviewed_by = '88888888-8888-4888-8888-888888888888'
            and import_row.gabarito_document_sha256
            = encode(
                extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'
            )
    ),
    1::bigint,
    'one published import manifest links the question with reviewed ' ||
        'rights and answer-key hash'
);

select ok(
    exists (
        select 1
        from public.study_exam_question_import_approval_events as event_row
        inner join public.study_exam_question_imports as import_row
            on event_row.import_id = import_row.id
        inner join public.study_questions as question_row
            on event_row.question_id = question_row.id
        where
            question_row.exam_name
            = 'ER PCPR published orphan reconciliation fixture'
            and event_row.actor_id = '88888888-8888-4888-8888-888888888888'
            and event_row.content_sha256
            = encode(
                extensions.digest(
                    convert_to(event_row.content_json, 'UTF8'), 'sha256'
                ),
                'hex'
            )
            and event_row.content_payload ->> 'reconciliationType'
            = 'published-orphan-provenance'
            and event_row.content_payload ->> 'questionVersionId' is not null
    ),
    'the immutable approval event records the exact content digest ' ||
        'and question version'
);

select is(
    (
        select count(*)
        from public.study_question_versions as version_row
        inner join public.study_questions as question_row
            on version_row.question_id = question_row.id
        where
            question_row.exam_name
            = 'ER PCPR published orphan reconciliation fixture'
            and version_row.change_source = 'study_questions'
    ),
    1::bigint,
    'the published question version trigger stores the ' ||
        'pre-reconciliation snapshot'
);

select ok(
    exists (
        select 1
        from _reconciliation_original as original_row
        inner join public.study_questions as question_row
            on original_row.id = question_row.id
        inner join public.study_question_answers as answer_row
            on question_row.id = answer_row.question_id
        where
            question_row.prompt = original_row.prompt
            and question_row.options = original_row.options
            and question_row.explanation = original_row.explanation
            and question_row.published = original_row.published
            and answer_row.answer = original_row.answer
            and answer_row.explanation = original_row.answer_explanation
            and question_row.source_fingerprint
            = public.fingerprint_official_exam_question(
                question_row.prompt, question_row.options
            )
    ),
    'question text, options, answer, explanation and publication ' ||
        'remain unchanged'
);

select throws_ok(
    $sql$
    select public.reconcile_published_official_exam_question_provenance(
      (select id from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/concursos/fixture',
      (select source_document_sha256 from public.study_questions
        where exam_name = 'ER PCPR published orphan reconciliation fixture'),
      'https://conhecimento.fgv.br/sites/default/files/concursos/gabarito-fixture.pdf',
      encode(extensions.digest('ER PCPR answer key PDF', 'sha256'), 'hex'),
      'd',
      'Revisão manual de fixture com mais de oitenta caracteres para conferir a autorização.',
      true
    )
  $sql$,
    '23514',
    'A questão já possui fingerprint; esta operação aceita somente ' ||
        'registros órfãos sem fingerprint.',
    'the same published question cannot be reconciled twice'
);

reset role;
select finish() as test_results;
rollback;
