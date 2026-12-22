-- Guard the statement-scoped official-import context in study_questions RLS.
-- Existing mutation tests continue to cover admin/non-admin access behavior.
begin;

select plan(3);

select ok(
    exists (
        select 1
        from pg_policies
        where
            schemaname = 'public'
            and tablename = 'study_questions'
            and policyname = 'Admins can update study questions'
            and cmd = 'UPDATE'
            and roles = array['authenticated']::name []
            and position('app_metadata' in qual) > 0
            and position('app_metadata' in with_check) > 0
            and position('admin' in qual) > 0
            and position('admin' in with_check) > 0
            and position('exam_import' in qual) > 0
            and position('exam_import' in with_check) > 0
            and position('created_by' in with_check) > 0
    ),
    'question UPDATE remains admin-only for authenticated users'
);

select ok(
    exists (
        select 1
        from pg_policies
        where
            schemaname = 'public'
            and tablename = 'study_questions'
            and policyname = 'Admins can update study questions'
            and position('SELECT current_setting(' in qual) > 0
            and char_length(qual)
                - char_length(replace(qual, 'current_setting(', ''))
                = char_length('current_setting(')
    ),
    'USING evaluates the official-import context through one initPlan'
);

select ok(
    exists (
        select 1
        from pg_policies
        where
            schemaname = 'public'
            and tablename = 'study_questions'
            and policyname = 'Admins can update study questions'
            and position('SELECT current_setting(' in with_check) > 0
            and char_length(with_check)
                - char_length(replace(with_check, 'current_setting(', ''))
                = char_length('current_setting(')
            and position('study_exam_question_imports' in with_check) > 0
            and position('quarantined' in with_check) > 0
            and position('pending' in with_check) > 0
    ),
    'WITH CHECK keeps manifest and pending/quarantined gates with one initPlan'
);

select * from finish(); -- noqa: AM04
rollback;
