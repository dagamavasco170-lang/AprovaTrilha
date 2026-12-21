-- RLS and workflow contract for learner-submitted question issue reports.
begin;
select plan(16);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('22222222-2222-2222-2222-222222222222','authenticated','authenticated','issue-admin@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('33333333-3333-3333-3333-333333333333','authenticated','authenticated','issue-user@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
 ('44444444-4444-4444-4444-444444444444','authenticated','authenticated','issue-second-user@example.test','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.study_questions
 (discipline,topic,difficulty,board,exam_name,exam_year,prompt,options,explanation,source_url,rights_holder,license_status,published,created_by)
values
 ('Direito Administrativo','Atos administrativos','Fácil','Fixture','ER issue report fixture',2026,
  'Enunciado de teste para sinalização de qualidade.','["A","B"]'::jsonb,'Explicação de teste.',
  'https://example.com/issue-report','Fixture','public_domain',true,'22222222-2222-2222-2222-222222222222');

insert into public.study_questions
 (discipline,topic,difficulty,board,exam_name,exam_year,prompt,options,explanation,source_url,rights_holder,license_status,published,created_by)
values
 ('Direito Administrativo','Atos administrativos','Fácil','Fixture','ER unpublished issue report fixture',2026,
  'Enunciado privado de teste para sinalização.','["A","B"]'::jsonb,'Explicação de teste.',
  'https://example.com/issue-report-private','Fixture','public_domain',false,'22222222-2222-2222-2222-222222222222');

create temporary table issue_report_fixture_ids (exam_name text primary key, question_id bigint);
insert into issue_report_fixture_ids
select exam_name,id from public.study_questions where exam_name in ('ER issue report fixture','ER unpublished issue report fixture');
grant select on issue_report_fixture_ids to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","app_metadata":{}}';
set local request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';

insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
select id,'33333333-3333-3333-3333-333333333333','incorrect_answer','Relato de teste sobre gabarito incorreto.'
from public.study_questions where exam_name='ER issue report fixture';

select is((select count(*) from public.study_question_issue_reports),1::bigint,'reporter can insert a report for a persisted question');
select is((select count(*) from public.study_question_issue_reports where reported_by='33333333-3333-3333-3333-333333333333'),1::bigint,'reporter can read own report');

select throws_ok(
 $test$insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
   select id,'22222222-2222-2222-2222-222222222222','other','Tentativa de falsificar o autor do relato.'
   from public.study_questions where exam_name='ER issue report fixture'$test$,
 '42501',
 'new row violates row-level security policy for table "study_question_issue_reports"',
 'reporter cannot submit a report as another user'
);
select throws_ok(
 $test$insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
   select question_id,'33333333-3333-3333-3333-333333333333','other','Relato sobre questão não publicada.'
   from issue_report_fixture_ids where exam_name='ER unpublished issue report fixture'$test$,
 '42501',
 'new row violates row-level security policy for table "study_question_issue_reports"',
 'reporter cannot report an unpublished question'
);
select throws_ok(
 $test$insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
   select id,'33333333-3333-3333-3333-333333333333','invalid_type','Relato com categoria inválida.'
   from public.study_questions where exam_name='ER issue report fixture'$test$,
 '23514',
 null,
 'issue category is constrained by the database'
);
select throws_ok(
 $test$insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
   select id,'33333333-3333-3333-3333-333333333333','other','curto'
   from public.study_questions where exam_name='ER issue report fixture'$test$,
 '23514',
 null,
 'description length is constrained by the database'
);
select throws_ok(
 $test$insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
   select id,'33333333-3333-3333-3333-333333333333','incorrect_answer','Segundo relato pendente duplicado.'
   from public.study_questions where exam_name='ER issue report fixture'$test$,
 '23505',
 null,
 'duplicate pending report by same user and category is rejected'
);

update public.study_question_issue_reports set status='resolved'
where reported_by='33333333-3333-3333-3333-333333333333';
reset role;
select is((select status from public.study_question_issue_reports where reported_by='33333333-3333-3333-3333-333333333333'),'pending','non-admin cannot resolve a report');

-- A second authenticated account must not inherit another account's rows or
-- administrative privileges from user-editable JWT metadata.
set local role authenticated;
set local request.jwt.claims = '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated","app_metadata":{},"user_metadata":{"role":"admin"}}';
set local request.jwt.claim.sub = '44444444-4444-4444-4444-444444444444';

select ok(
  auth.uid() = '44444444-4444-4444-4444-444444444444'::uuid
  and coalesce(auth.jwt() -> 'user_metadata' ->> 'role', '') = 'admin'
  and coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin',
  'second account user_metadata cannot grant admin authorization'
);
select is(
  (select count(*) from public.study_question_issue_reports where reported_by='33333333-3333-3333-3333-333333333333'),
  0::bigint,
  'second account cannot read the first account report'
);
insert into public.study_question_issue_reports(question_id,reported_by,issue_type,description)
select id,'44444444-4444-4444-4444-444444444444','statement_error','Segundo usuário reporta sua própria questão de teste.'
from public.study_questions where exam_name='ER issue report fixture';
select is(
  (select count(*) from public.study_question_issue_reports where reported_by='44444444-4444-4444-4444-444444444444'),
  1::bigint,
  'second account can submit and read its own report'
);
update public.study_question_issue_reports
set status='invalid', reviewed_by='44444444-4444-4444-4444-444444444444', reviewed_at=now()
where reported_by='33333333-3333-3333-3333-333333333333';
reset role;
select is(
  (select status from public.study_question_issue_reports where reported_by='33333333-3333-3333-3333-333333333333'),
  'pending',
  'second account cannot update another account report'
);

set local role authenticated;
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","app_metadata":{}}';
set local request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
select is(
  (select count(*) from public.study_question_issue_reports where reported_by='44444444-4444-4444-4444-444444444444'),
  0::bigint,
  'first account cannot read the second account report'
);
reset role;

set local role authenticated;
set local request.jwt.claims = '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated","app_metadata":{"role":"admin"}}';
set local request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';

select is((select count(*) from public.study_question_issue_reports),2::bigint,'admin can read both accounts reports in the review queue');
update public.study_question_issue_reports
set status='resolved',reviewed_by='22222222-2222-2222-2222-222222222222',reviewed_at=now(),admin_notes='Revisado no teste.'
where status='pending';
select is((select status from public.study_question_issue_reports limit 1),'resolved','admin can resolve a pending report with reviewer metadata');
select ok((select reviewed_by='22222222-2222-2222-2222-222222222222' and reviewed_at is not null from public.study_question_issue_reports limit 1),'review metadata is retained');

reset role;
select * from finish();
rollback;
