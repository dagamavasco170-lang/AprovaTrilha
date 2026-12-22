-- Evaluate the official-import write context once per statement, not per row.
-- Keep the trusted admin claim, role scope and import-manifest checks unchanged.

drop policy if exists "Admins can update study questions"
on public.study_questions;

create policy "Admins can update study questions"
on public.study_questions
for update to authenticated
using (
    coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
    and (
        origin is distinct from 'exam_import'
        or (
            select current_setting('editalradar.official_import_write', true)
        ) = any(array['remediation'::text, 'approval'::text])
    )
)
with check (
    coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
    and (
        (
            origin is distinct from 'exam_import'
            and (created_by = (select auth.uid()) or origin = 'ai_generated')
        )
        or (
            origin = 'exam_import'
            and (
                select current_setting('editalradar.official_import_write', true)
            ) = any(array['remediation'::text, 'approval'::text])
            and exists (
                select 1
                from public.study_exam_question_imports linked_import
                where
                    linked_import.published_question_id = study_questions.id
                    and linked_import.status = any(
                        array['quarantined'::text, 'pending'::text]
                    )
                    and linked_import.source_document_sha256
                        = study_questions.source_document_sha256
                    and linked_import.source_page = study_questions.source_page
                    and linked_import.source_question_number
                        = study_questions.source_question_number
                    and linked_import.board = study_questions.board
                    and linked_import.exam_name = study_questions.exam_name
                    and linked_import.exam_year = study_questions.exam_year
                    and linked_import.exam_pdf_url = study_questions.source_url
            )
        )
    )
);
