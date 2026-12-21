-- Immutable snapshots for every material edit to an already-published question.
-- The live row keeps its canonical ID; this table stores prior content.
-- before each transaction's first material change to that question.

create table if not exists public.study_question_versions (
    id bigint generated always as identity primary key,
    question_id bigint not null
    references public.study_questions (id) on delete restrict,
    version_number integer not null check (version_number > 0),
    snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
    snapshot_sha256 text not null
    check (snapshot_sha256 ~ '^[0-9a-f]{64}$'),
    change_reason text not null
    check (char_length(btrim(change_reason)) between 20 and 1000),
    actor_id uuid,
    actor_role text not null check (
        char_length(btrim(actor_role)) between 1 and 80
    ),
    change_source text not null
    check (change_source in ('study_questions', 'study_question_answers')),
    transaction_id xid8 not null default pg_catalog.pg_current_xact_id(),
    created_at timestamptz not null default now(),
    constraint study_question_versions_question_number_uidx
    unique (question_id, version_number),
    constraint study_question_versions_question_transaction_uidx
    unique (question_id, transaction_id)
);

create index if not exists study_question_versions_question_created_idx
on public.study_question_versions (question_id, created_at desc);

alter table public.study_question_versions enable row level security;

revoke all on public.study_question_versions
from public, anon, authenticated, service_role;
grant select on public.study_question_versions
to authenticated, service_role;

drop policy if exists study_question_versions_admin_read
on public.study_question_versions;
create policy study_question_versions_admin_read
on public.study_question_versions
for select to authenticated
using (
    coalesce((select auth.jwt() -> 'app_metadata' ->> 'role'), '') = 'admin'
);

create or replace function public.prevent_study_question_version_mutation()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  raise exception 'O histórico de versões de questões é imutável.'
    using errcode = '55000';
end;
$$;

revoke all on function public.prevent_study_question_version_mutation()
from public, anon, authenticated;

drop trigger if exists study_question_versions_immutable
on public.study_question_versions;
create trigger study_question_versions_immutable
before update or delete on public.study_question_versions
for each row
execute function public.prevent_study_question_version_mutation();

create or replace function public.capture_study_question_version(
    p_question_id bigint,
    p_question_snapshot jsonb,
    p_answer_snapshot jsonb,
    p_change_source text
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
declare
  v_transaction_id xid8 := pg_catalog.pg_current_xact_id();
  v_reason text;
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_snapshot jsonb;
  v_snapshot_sha256 text;
  v_version_number integer;
begin
  if p_change_source not in ('study_questions', 'study_question_answers')
     or p_question_snapshot is null
     or jsonb_typeof(p_question_snapshot) is distinct from 'object' then
    raise exception 'Snapshot de versão inválido.'
      using errcode = '22023';
  end if;

  -- Question row locks serialize edits; this check also coalesces question
  -- and answer changes into one version when they share the same transaction.
  if exists (
    select 1
      from public.study_question_versions version_row
     where version_row.question_id = p_question_id
       and version_row.transaction_id = v_transaction_id
  ) then
    return;
  end if;

  v_reason := nullif(
    btrim(pg_catalog.current_setting('editalradar.question_change_reason', true)),
    ''
  );
  if v_reason is null or char_length(v_reason) < 20 or char_length(v_reason) > 1000 then
    raise exception
      'Questões publicadas exigem justificativa entre 20 e 1000 caracteres.'
      using errcode = '22023';
  end if;

  v_actor_role := coalesce(
    nullif(auth.jwt() -> 'app_metadata' ->> 'role', ''),
    nullif(auth.jwt() ->> 'role', ''),
    nullif(pg_catalog.current_setting('role', true), ''),
    session_user::text
  );

  v_snapshot := pg_catalog.jsonb_build_object(
    'question', p_question_snapshot,
    'answer', p_answer_snapshot
  );
  v_snapshot_sha256 := pg_catalog.encode(
    extensions.digest(
      pg_catalog.convert_to(v_snapshot::text, 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  select coalesce(max(version_row.version_number), 0) + 1
    into v_version_number
    from public.study_question_versions version_row
   where version_row.question_id = p_question_id;

  insert into public.study_question_versions (
    question_id,
    version_number,
    snapshot,
    snapshot_sha256,
    change_reason,
    actor_id,
    actor_role,
    change_source,
    transaction_id
  ) values (
    p_question_id,
    v_version_number,
    v_snapshot,
    v_snapshot_sha256,
    v_reason,
    v_actor_id,
    v_actor_role,
    p_change_source,
    v_transaction_id
  )
  on conflict (question_id, transaction_id) do nothing;
end;
$$;

revoke all on function public.capture_study_question_version(
    bigint, jsonb, jsonb, text
)
from public, anon, authenticated;

create or replace function
public.capture_published_study_question_before_update()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
declare
  v_answer_snapshot jsonb;
begin
  -- The first transition to published is not a revision. This marker lets the
  -- answer trigger recognize the second half of an atomic first publication.
  if old.published is not true then
    if new.published is true then
      perform pg_catalog.set_config(
        'editalradar.question_initial_publication_ids',
        (
          coalesce(
            nullif(
              pg_catalog.current_setting(
                'editalradar.question_initial_publication_ids',
                true
              ),
              ''
            )::jsonb,
            '[]'::jsonb
          ) || pg_catalog.jsonb_build_array(new.id::text)
        )::text,
        true
      );
    end if;
    return new;
  end if;

  if old.origin = 'ai_generated' then
    return new;
  end if;

  -- Publication/review state transitions are workflow metadata, not edits
  -- to the question's pedagogical content (for example, source quarantine).
  if (
      pg_catalog.to_jsonb(new)
      - 'updated_at'
      - 'published'
      - 'review_status'
      - 'reviewed_at'
  ) is not distinct from (
      pg_catalog.to_jsonb(old)
      - 'updated_at'
      - 'published'
      - 'review_status'
      - 'reviewed_at'
  ) then
    return new;
  end if;

  select pg_catalog.to_jsonb(answer_row)
    into v_answer_snapshot
    from public.study_question_answers answer_row
   where answer_row.question_id = old.id;

  perform public.capture_study_question_version(
    old.id,
    pg_catalog.to_jsonb(old),
    v_answer_snapshot,
    'study_questions'
  );

  return new;
end;
$$;

revoke all on function public.capture_published_study_question_before_update()
from public, anon, authenticated;

drop trigger if exists study_questions_capture_published_version
on public.study_questions;
create trigger study_questions_capture_published_version
before update on public.study_questions
for each row
execute function public.capture_published_study_question_before_update();

create or replace function
public.capture_published_study_question_answer_version()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, extensions
as $$
declare
  v_question_id bigint;
  v_question_snapshot jsonb;
  v_answer_snapshot jsonb;
  v_question_created_at timestamptz;
begin
  if tg_op = 'UPDATE'
     and (pg_catalog.to_jsonb(new) - 'updated_at')
         is not distinct from (pg_catalog.to_jsonb(old) - 'updated_at') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    v_question_id := new.question_id;
  else
    v_question_id := old.question_id;
  end if;

  select
    pg_catalog.to_jsonb(question_row),
    question_row.created_at
    into v_question_snapshot, v_question_created_at
    from public.study_questions question_row
   where question_row.id = v_question_id
     and question_row.published is true
     and question_row.origin is distinct from 'ai_generated'
   for update of question_row;

  if not found then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  -- Automated publication can insert a published question or publish an
  -- existing draft before writing its answer. Neither is a post-publication edit.
  if coalesce(
       nullif(
         pg_catalog.current_setting(
           'editalradar.question_initial_publication_ids',
           true
         ),
         ''
       )::jsonb,
       '[]'::jsonb
     ) @> pg_catalog.jsonb_build_array(v_question_id::text)
     or v_question_created_at = pg_catalog.transaction_timestamp() then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  select pg_catalog.to_jsonb(answer_row)
    into v_answer_snapshot
    from public.study_question_answers answer_row
   where answer_row.question_id = v_question_id;

  perform public.capture_study_question_version(
    v_question_id,
    v_question_snapshot,
    v_answer_snapshot,
    'study_question_answers'
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function public.capture_published_study_question_answer_version()
from public, anon, authenticated;

drop trigger if exists study_question_answers_capture_published_version
on public.study_question_answers;
create trigger study_question_answers_capture_published_version
before insert or update or delete on public.study_question_answers
for each row
execute function public.capture_published_study_question_answer_version();

comment on table public.study_question_versions is
'Append-only snapshots taken before edits to published questions and answers.';

comment on column public.study_question_versions.snapshot_sha256 is
'SHA-256 of the exact JSONB snapshot text for integrity verification.';

comment on function public.capture_study_question_version(
    bigint, jsonb, jsonb, text
) is
'Internal helper requires a transaction-local reason before question edits.';


create or replace function public.prevent_published_study_question_delete()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if old.published is true then
    raise exception
      'Questões publicadas não podem ser excluídas diretamente.'
      using errcode = '55000';
  end if;

  return old;
end;
$$;

revoke all on function public.prevent_published_study_question_delete()
from public, anon, authenticated;

drop trigger if exists study_questions_preserve_published_identity
on public.study_questions;
create trigger study_questions_preserve_published_identity
before delete on public.study_questions
for each row
execute function public.prevent_published_study_question_delete();

comment on function public.prevent_published_study_question_delete() is
'Prevents deleting and recreating a published question with a new ID.';
