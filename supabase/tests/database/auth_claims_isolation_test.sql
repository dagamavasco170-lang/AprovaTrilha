-- Account isolation and trusted claims for issue reports.
-- All fixtures are local and rolled back at the end of the test.
begin;

select plan(11);

insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values
(
    '22222222-2222-2222-2222-222222222222',
    'authenticated',
    'authenticated',
    'issue-admin@example.test',
    '',
    now(),
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
),
(
    '33333333-3333-3333-3333-333333333333',
    'authenticated',
    'authenticated',
    'issue-user@example.test',
    '',
    now(),
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
),
(
    '44444444-4444-4444-4444-444444444444',
    'authenticated',
    'authenticated',
    'issue-second-user@example.test',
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
    license_status, published, created_by
)
values (
    'Direito Administrativo',
    'Atos administrativos',
    'Fácil',
    'Fixture',
    'ER issue claims fixture',
    2026,
    'Enunciado de teste para isolamento de contas.',
    '["A","B"]'::jsonb,
    'Explicação de teste.',
    'https://example.com/issue-claims',
    'Fixture',
    'public_domain',
    true,
    '22222222-2222-2222-2222-222222222222'
);

set local role authenticated;
select set_config(
    'request.jwt.claims',
    $claims$
    {
        "sub": "33333333-3333-3333-3333-333333333333",
        "role": "authenticated",
        "app_metadata": {},
        "user_metadata": {"role":"admin"}
    }
    $claims$,
    true
) as claims_configured;
select set_config(
    'request.jwt.claim.sub',
    '33333333-3333-3333-3333-333333333333',
    true
) as subject_configured;
select ok(
    auth.uid() = '33333333-3333-3333-3333-333333333333'::uuid
    and auth.jwt() -> 'user_metadata' ->> 'role' = 'admin'
    and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin',
    'user-editable metadata cannot grant the admin role'
);

select is(
    (select count(*) from public.study_question_issue_reports),
    0::bigint,
    'first account cannot see reports before creating one'
);

insert into public.study_question_issue_reports (
    question_id, reported_by, issue_type, description
)
select
    id,
    '33333333-3333-3333-3333-333333333333' as reported_by,
    'incorrect_answer' as issue_type,
    'Primeiro usuário relata um problema na questão de teste.' as description
from public.study_questions
where exam_name = 'ER issue claims fixture';

select is(
    (
        select count(*)
        from public.study_question_issue_reports
        where reported_by = '33333333-3333-3333-3333-333333333333'
    ),
    1::bigint,
    'first account can read its own report'
);

reset role;
set local role authenticated;
select set_config(
    'request.jwt.claims',
    $claims$
    {
        "sub": "44444444-4444-4444-4444-444444444444",
        "role": "authenticated",
        "app_metadata": {},
        "user_metadata": {}
    }
    $claims$,
    true
) as claims_configured;
select set_config(
    'request.jwt.claim.sub',
    '44444444-4444-4444-4444-444444444444',
    true
) as subject_configured;
select is(
    (select count(*) from public.study_question_issue_reports),
    0::bigint,
    'second account cannot read the first account report'
);

select throws_ok(
    $rls$
        insert into public.study_question_issue_reports (
            question_id, reported_by, issue_type, description
        )
        select
            id,
            '33333333-3333-3333-3333-333333333333' as reported_by,
            'other' as issue_type,
            'Segundo usuário tenta registrar uma denúncia em nome de outra conta.' as description
        from public.study_questions
        where exam_name = 'ER issue claims fixture'
    $rls$,
    '42501',
    null,
    'second account cannot create a report for another account'
);

insert into public.study_question_issue_reports (
    question_id, reported_by, issue_type, description
)
select
    id,
    '44444444-4444-4444-4444-444444444444' as reported_by,
    'statement_error' as issue_type,
    'Segundo usuário relata um problema na questão de teste.' as description
from public.study_questions
where exam_name = 'ER issue claims fixture';

select is(
    (
        select count(*)
        from public.study_question_issue_reports
        where reported_by = '44444444-4444-4444-4444-444444444444'
    ),
    1::bigint,
    'second account can create and read its own report'
);

update public.study_question_issue_reports
set
    status = 'invalid',
    reviewed_by = '44444444-4444-4444-4444-444444444444',
    reviewed_at = now()
where reported_by = '33333333-3333-3333-3333-333333333333';

reset role;
set local role authenticated;
select set_config(
    'request.jwt.claims',
    $claims$
    {
        "sub": "33333333-3333-3333-3333-333333333333",
        "role": "authenticated",
        "app_metadata": {},
        "user_metadata": {"role":"admin"}
    }
    $claims$,
    true
) as claims_configured;
select set_config(
    'request.jwt.claim.sub',
    '33333333-3333-3333-3333-333333333333',
    true
) as subject_configured;
select is(
    (
        select status
        from public.study_question_issue_reports
        where reported_by = '33333333-3333-3333-3333-333333333333'
    ),
    'pending',
    'second account cannot update the first account report'
);

select is(
    (
        select count(*)
        from public.study_question_issue_reports
        where reported_by = '44444444-4444-4444-4444-444444444444'
    ),
    0::bigint,
    'first account cannot read the second account report'
);

reset role;
set local role authenticated;
select set_config(
    'request.jwt.claims',
    $claims$
    {
        "sub": "22222222-2222-2222-2222-222222222222",
        "role": "authenticated",
        "app_metadata": {"role":"admin"},
        "user_metadata": {}
    }
    $claims$,
    true
) as claims_configured;
select set_config(
    'request.jwt.claim.sub',
    '22222222-2222-2222-2222-222222222222',
    true
) as subject_configured;
select is(
    (select count(*) from public.study_question_issue_reports),
    2::bigint,
    'admin app_metadata claim can read both accounts reports'
);

update public.study_question_issue_reports
set
    status = 'resolved',
    reviewed_by = '22222222-2222-2222-2222-222222222222',
    reviewed_at = now(),
    admin_notes = 'Revisado no teste.'
where status = 'pending';

select is(
    (
        select count(*)
        from public.study_question_issue_reports
        where status = 'resolved'
    ),
    2::bigint,
    'admin can resolve reports from both accounts'
);

select ok(
    (
        select
            bool_and(
                reviewed_by = '22222222-2222-2222-2222-222222222222'
                and reviewed_at is not null
            )
        from public.study_question_issue_reports
    ),
    'admin review metadata records the authenticated administrator'
);

reset role;
select finish();
rollback;
