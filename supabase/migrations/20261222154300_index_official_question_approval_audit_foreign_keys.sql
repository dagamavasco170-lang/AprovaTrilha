-- Add covering indexes for the official-import approval audit foreign keys.
create index if not exists
    study_exam_import_approval_consumptions_import_id_idx
    on public.study_exam_question_import_approval_consumptions (import_id);

create index if not exists
    study_exam_import_approval_consumptions_question_id_idx
    on public.study_exam_question_import_approval_consumptions (question_id);

create index if not exists
    study_exam_import_approval_consumptions_run_id_idx
    on public.study_exam_question_import_approval_consumptions (run_id);

create index if not exists
    study_exam_import_approval_events_question_id_idx
    on public.study_exam_question_import_approval_events (question_id);

create index if not exists
    study_exam_import_approval_events_remediation_audit_id_idx
    on public.study_exam_question_import_approval_events (remediation_audit_id);

create index if not exists
    study_exam_import_approval_events_supersedes_event_id_idx
    on public.study_exam_question_import_approval_events (supersedes_event_id);
