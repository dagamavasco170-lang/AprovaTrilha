-- Cover every approval-audit foreign key reported as unindexed.
begin;

select plan(6);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_consumptions'
            )
            and indexname = (
                'study_exam_import_approval_consumptions_import_id_idx'
            )
            and indexdef like '% (import_id)'
    ),
    'approval consumptions are indexed by import'
);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_consumptions'
            )
            and indexname = (
                'study_exam_import_approval_consumptions_question_id_idx'
            )
            and indexdef like '% (question_id)'
    ),
    'approval consumptions are indexed by question'
);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_consumptions'
            )
            and indexname = (
                'study_exam_import_approval_consumptions_run_id_idx'
            )
            and indexdef like '% (run_id)'
    ),
    'approval consumptions are indexed by run'
);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_events'
            )
            and indexname = (
                'study_exam_import_approval_events_question_id_idx'
            )
            and indexdef like '% (question_id)'
    ),
    'approval events are indexed by question'
);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_events'
            )
            and indexname = (
                'study_exam_import_approval_events_remediation_audit_id_idx'
            )
            and indexdef like '% (remediation_audit_id)'
    ),
    'approval events are indexed by remediation audit'
);

select ok(
    exists (
        select 1
        from pg_indexes
        where
            schemaname = 'public'
            and tablename = (
                'study_exam_question_import_approval_events'
            )
            and indexname = (
                'study_exam_import_approval_events_supersedes_event_id_idx'
            )
            and indexdef like '% (supersedes_event_id)'
    ),
    'approval events are indexed by superseded event'
);

select * from finish(); -- noqa: AM04
rollback;
