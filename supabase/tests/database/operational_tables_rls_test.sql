-- Behavioral access-control checks for operational data surfaces.
-- Fixtures run only in the local Supabase test database and are rolled back.
begin;

select plan(41);

insert into auth.users (
    id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
values (
    '88888888-8888-4888-8888-888888888888',
    'authenticated',
    'authenticated',
    'operational-rls-fixture@example.test',
    '',
    now(),
    '{}'::jsonb,
    '{}'::jsonb,
    now(),
    now()
);

insert into public.app_diagnostics (
    client_id, platform, level, event, message
)
values (
    'edr-rls-operational-fixture',
    'web',
    'error',
    'fixture',
    'Transactional fixture for RLS tests'
);

insert into public.push_devices (
    token, user_id, platform
)
values (
    'ffffffffffffffffffffffffffffffffffffffff',
    '88888888-8888-4888-8888-888888888888',
    'android'
);

insert into public.push_delivery_failures (
    token_fingerprint, error_code, attempt_count
)
values (
    'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    'FIXTURE_ONLY',
    1
);

insert into private.push_worker_runs (
    recorded_at, processed
)
values (
    '2000-01-01 00:00:00+00'::timestamptz,
    7
);

select ok(
    (
        select count(*) = 4 and bool_and(c.relrowsecurity)
        from pg_class as c
        where (
            c.relnamespace = 'public'::regnamespace
            and c.relname in (
                'app_diagnostics',
                'push_devices',
                'push_delivery_failures'
            )
        )
        or (
            c.relnamespace = 'private'::regnamespace
            and c.relname = 'push_worker_runs'
        )
    ),
    'all four operational tables have RLS enabled'
);

select ok(
    not exists (
        select 1
        from pg_policies
        where (
            (
                schemaname = 'public'
                and tablename in (
                    'app_diagnostics',
                    'push_devices',
                    'push_delivery_failures'
                )
            )
            or (
                schemaname = 'private'
                and tablename = 'push_worker_runs'
            )
        )
        and roles && array['anon', 'authenticated']::name []
    ),
    'operational tables expose no client-role RLS policies'
);

select ok(
    not has_schema_privilege('anon', 'private', 'USAGE'),
    'anon cannot use the private schema'
);

select ok(
    not has_table_privilege(
        'authenticated',
        'private.push_worker_runs',
        'SELECT'
    ),
    'authenticated cannot read private.push_worker_runs'
);

select ok(
    has_schema_privilege('service_role', 'private', 'USAGE')
    and has_table_privilege(
        'service_role',
        'private.push_worker_runs',
        'SELECT'
    )
    and has_table_privilege(
        'service_role',
        'private.push_worker_runs',
        'INSERT'
    )
    and has_table_privilege(
        'service_role',
        'private.push_worker_runs',
        'DELETE'
    )
    and has_table_privilege(
        'service_role',
        'public.app_diagnostics',
        'INSERT'
    )
    and has_table_privilege(
        'service_role',
        'public.push_devices',
        'UPDATE'
    )
    and has_table_privilege(
        'service_role',
        'public.push_delivery_failures',
        'INSERT'
    )
    and has_table_privilege(
        'service_role',
        'public.push_delivery_failures',
        'SELECT'
    ),
    'service_role retains required operational access'
);

set local role anon;

select throws_ok(
    $rls$
        select *
        from public.app_diagnostics
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'anon cannot SELECT app_diagnostics'
);

select throws_ok(
    $rls$
        insert into public.app_diagnostics (
            client_id, platform, level, event, message
        )
        values (
            'edr-rls-unauthorized-client',
            'web',
            'error',
            'unauthorized',
            'Rejected client insert'
        )
    $rls$,
    '42501',
    null,
    'anon cannot INSERT app_diagnostics'
);

select throws_ok(
    $rls$
        update public.app_diagnostics
        set message = 'unauthorized update'
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'anon cannot UPDATE app_diagnostics'
);

select throws_ok(
    $rls$
        delete from public.app_diagnostics
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'anon cannot DELETE app_diagnostics'
);

select throws_ok(
    $rls$
        select *
        from public.push_devices
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'anon cannot SELECT push_devices'
);

select throws_ok(
    $rls$
        insert into public.push_devices (token, user_id, platform)
        values (
            'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            '88888888-8888-4888-8888-888888888888',
            'android'
        )
    $rls$,
    '42501',
    null,
    'anon cannot INSERT push_devices'
);

select throws_ok(
    $rls$
        update public.push_devices
        set enabled = false
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'anon cannot UPDATE push_devices'
);

select throws_ok(
    $rls$
        delete from public.push_devices
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'anon cannot DELETE push_devices'
);

select throws_ok(
    $rls$
        select *
        from public.push_delivery_failures
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'anon cannot SELECT push_delivery_failures'
);

select throws_ok(
    $rls$
        insert into public.push_delivery_failures (
            token_fingerprint, error_code, attempt_count
        )
        values (
            'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            'UNAUTHORIZED_TEST',
            1
        )
    $rls$,
    '42501',
    null,
    'anon cannot INSERT push_delivery_failures'
);

select throws_ok(
    $rls$
        update public.push_delivery_failures
        set error_code = 'UNAUTHORIZED_UPDATE'
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'anon cannot UPDATE push_delivery_failures'
);

select throws_ok(
    $rls$
        delete from public.push_delivery_failures
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'anon cannot DELETE push_delivery_failures'
);

select throws_ok(
    $rls$
        select *
        from private.push_worker_runs
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'anon cannot SELECT private.push_worker_runs'
);

select throws_ok(
    $rls$
        insert into private.push_worker_runs default values
    $rls$,
    '42501',
    null,
    'anon cannot INSERT private.push_worker_runs'
);

select throws_ok(
    $rls$
        update private.push_worker_runs
        set processed = 999
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'anon cannot UPDATE private.push_worker_runs'
);

select throws_ok(
    $rls$
        delete from private.push_worker_runs
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'anon cannot DELETE private.push_worker_runs'
);

reset role;

set local role authenticated;

select throws_ok(
    $rls$
        select *
        from public.app_diagnostics
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'authenticated cannot SELECT app_diagnostics'
);

select throws_ok(
    $rls$
        insert into public.app_diagnostics (
            client_id, platform, level, event, message
        )
        values (
            'edr-rls-unauthorized-client',
            'web',
            'error',
            'unauthorized',
            'Rejected client insert'
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot INSERT app_diagnostics'
);

select throws_ok(
    $rls$
        update public.app_diagnostics
        set message = 'unauthorized update'
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'authenticated cannot UPDATE app_diagnostics'
);

select throws_ok(
    $rls$
        delete from public.app_diagnostics
        where client_id = 'edr-rls-operational-fixture'
    $rls$,
    '42501',
    null,
    'authenticated cannot DELETE app_diagnostics'
);

select throws_ok(
    $rls$
        select *
        from public.push_devices
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'authenticated cannot SELECT push_devices'
);

select throws_ok(
    $rls$
        insert into public.push_devices (token, user_id, platform)
        values (
            'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            '88888888-8888-4888-8888-888888888888',
            'android'
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot INSERT push_devices'
);

select throws_ok(
    $rls$
        update public.push_devices
        set enabled = false
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'authenticated cannot UPDATE push_devices'
);

select throws_ok(
    $rls$
        delete from public.push_devices
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    $rls$,
    '42501',
    null,
    'authenticated cannot DELETE push_devices'
);

select throws_ok(
    $rls$
        select *
        from public.push_delivery_failures
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot SELECT push_delivery_failures'
);

select throws_ok(
    $rls$
        insert into public.push_delivery_failures (
            token_fingerprint, error_code, attempt_count
        )
        values (
            'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
            'UNAUTHORIZED_TEST',
            1
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot INSERT push_delivery_failures'
);

select throws_ok(
    $rls$
        update public.push_delivery_failures
        set error_code = 'UNAUTHORIZED_UPDATE'
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot UPDATE push_delivery_failures'
);

select throws_ok(
    $rls$
        delete from public.push_delivery_failures
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    $rls$,
    '42501',
    null,
    'authenticated cannot DELETE push_delivery_failures'
);

select throws_ok(
    $rls$
        select *
        from private.push_worker_runs
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'authenticated cannot SELECT private.push_worker_runs'
);

select throws_ok(
    $rls$
        insert into private.push_worker_runs default values
    $rls$,
    '42501',
    null,
    'authenticated cannot INSERT private.push_worker_runs'
);

select throws_ok(
    $rls$
        update private.push_worker_runs
        set processed = 999
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'authenticated cannot UPDATE private.push_worker_runs'
);

select throws_ok(
    $rls$
        delete from private.push_worker_runs
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    $rls$,
    '42501',
    null,
    'authenticated cannot DELETE private.push_worker_runs'
);

reset role;

select is(
    (
        select count(*)
        from public.app_diagnostics
        where client_id = 'edr-rls-operational-fixture'
    ),
    1::bigint,
    'app_diagnostics fixture remains unchanged'
);

select is(
    (
        select count(*)
        from public.push_devices
        where token = 'ffffffffffffffffffffffffffffffffffffffff'
    ),
    1::bigint,
    'push_devices fixture remains unchanged'
);

select is(
    (
        select count(*)
        from public.push_delivery_failures
        where token_fingerprint in (
            'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
        )
    ),
    1::bigint,
    'push_delivery_failures fixture remains unchanged'
);

select is(
    (
        select count(*)
        from private.push_worker_runs
        where recorded_at = '2000-01-01 00:00:00+00'::timestamptz
    ),
    1::bigint,
    'private.push_worker_runs fixture remains unchanged'
);

select finish();
rollback;
