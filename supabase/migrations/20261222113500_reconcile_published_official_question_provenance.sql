-- Reconcile an already-published official question that has no import manifest.
-- This is an admin-only, atomic attestation: it never republishes or rewrites question content.
create or replace function public.reconcile_published_official_exam_question_provenance(
    p_question_id bigint,
    p_source_landing_url text,
    p_exam_pdf_sha256 text,
    p_gabarito_source_url text,
    p_gabarito_document_sha256 text,
    p_answer text,
    p_review_notes text,
    p_admin_confirmation boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = pg_catalog, public, auth, extensions
as $reconcile$
declare
  v_question public.study_questions%rowtype;
  v_answer public.study_question_answers%rowtype;
  v_import_id bigint;
  v_event_id bigint;
  v_fingerprint text;
  v_answer_value text;
  v_exam_host text;
  v_landing_host text;
  v_gabarito_host text;
  v_content_payload jsonb;
  v_content_json text;
  v_content_sha256 text;
  v_question_version_id bigint;
  v_question_version_number integer;
  v_now timestamptz := now();
begin
  if auth.uid() is null
     or coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') <> 'admin' then
    raise exception 'Apenas administradores podem reconciliar a proveniência de questões oficiais.'
      using errcode = '42501';
  end if;

  if p_admin_confirmation is distinct from true then
    raise exception 'A conferência humana do PDF, do gabarito definitivo e dos direitos precisa ser confirmada.'
      using errcode = '22023';
  end if;

  if char_length(btrim(coalesce(p_review_notes, ''))) < 80
     or char_length(p_review_notes) > 3800 then
    raise exception 'A justificativa da reconciliação precisa conter entre 80 e 3800 caracteres.'
      using errcode = '22023';
  end if;

  if coalesce(p_exam_pdf_sha256, '') !~ '^[0-9a-f]{64}$'
     or coalesce(p_gabarito_document_sha256, '') !~ '^[0-9a-f]{64}$' then
    raise exception 'Os hashes SHA-256 da prova e do gabarito definitivo precisam ser válidos.'
      using errcode = '22023';
  end if;

  if coalesce(p_source_landing_url, '') !~ '^https://'
     or coalesce(p_gabarito_source_url, '') !~ '^https://'
     or position('@' in coalesce(p_source_landing_url, '')) > 0
     or position('@' in coalesce(p_gabarito_source_url, '')) > 0 then
    raise exception 'A página do concurso e o PDF do gabarito precisam usar URLs HTTPS válidas.'
      using errcode = '22023';
  end if;

  v_answer_value := lower(btrim(coalesce(p_answer, '')));
  if v_answer_value !~ '^[a-f]  select *
    into v_question
    from public.study_questions
   where id = p_question_id
     and origin = 'exam_import'
     and published is true
     and review_status = 'admin_approved'
     and license_status = 'official_publication'
     and rights_basis = 'official_publication'
   for update;

  if not found then
    raise exception 'A questão não existe ou não é uma questão oficial já publicada e aprovada.'
      using errcode = 'P0002';
  end if;

  if v_question.source_fingerprint is not null then
    raise exception 'A questão já possui fingerprint; esta operação aceita somente registros órfãos sem fingerprint.'
      using errcode = '23514';
  end if;

  if v_question.source_document_sha256 is null
     or v_question.source_document_sha256 !~ '^[0-9a-f]{64}$'
     or lower(v_question.source_document_sha256) is distinct from lower(p_exam_pdf_sha256)
     or v_question.source_page is null
     or v_question.source_page < 1
     or v_question.source_question_number is null
     or v_question.source_question_number < 1
     or coalesce(v_question.source_url, '') !~ '^https://'
     or char_length(btrim(coalesce(v_question.prompt, ''))) < 20
     or jsonb_typeof(v_question.options) is distinct from 'array'
     or jsonb_array_length(v_question.options) not between 2 and 6
     or char_length(btrim(coalesce(v_question.explanation, ''))) = 0 then
    raise exception 'A questão armazenada não possui conteúdo, localização ou hash de prova suficientes para reconciliação.'
      using errcode = '23514';
  end if;

  v_exam_host := lower(substring(v_question.source_url from '^https://([^/:?#]+)'));
  v_landing_host := lower(substring(p_source_landing_url from '^https://([^/:?#]+)'));
  v_gabarito_host := lower(substring(p_gabarito_source_url from '^https://([^/:?#]+)'));

  if v_exam_host is null
     or v_landing_host is distinct from v_exam_host
     or v_gabarito_host is distinct from v_exam_host
     or v_exam_host like '%@%'
     or not (
       v_exam_host ~ '\.(gov|jus|leg|mp|mil|def)\.br$'
       or v_exam_host = any(array[
         'cebraspe.org.br',
         'igeduc.selecao.net.br',
         'igeduc.org.br',
         'ibfc.org.br',
         'quadrix.org.br',
         'fundacaolasalle.org.br',
         'fgv.br',
         'concursosfcc.com.br',
         'fcc.org.br',
         'vunesp.com.br',
         'institutoaocp.org.br',
         'cesgranrio.org.br',
         'inbraedem.selecao.net.br',
         'anexos-r2.selecao.net.br',
         'ifg.edu.br',
         'idecan.org.br',
         'iades.com.br',
         'fepese.org.br',
         'fundatec.org.br',
         'consulplan.net',
         'institutolegalle.org.br',
         'legalleconcursos.com.br'
       ])
       or v_exam_host like '%.fgv.br'
       or v_exam_host like '%.cebraspe.org.br'
       or v_exam_host like '%.vunesp.com.br'
       or v_exam_host like '%.ibfc.org.br'
       or v_exam_host like '%.quadrix.org.br'
       or v_exam_host like '%.fundatec.org.br'
       or v_exam_host like '%.cesgranrio.org.br'
     ) then
    raise exception 'A página, a prova e o gabarito precisam estar no mesmo domínio oficial reconhecido.'
      using errcode = '22023';
  end if;

  select *
    into v_answer
    from public.study_question_answers
   where question_id = v_question.id
   for update;

  if not found
     or lower(btrim(v_answer.answer)) is distinct from v_answer_value
     or char_length(btrim(coalesce(v_answer.explanation, ''))) = 0
     or not exists (
       select 1
         from jsonb_array_elements(v_question.options) option_row(value)
        where lower(btrim(coalesce(option_row.value ->> 'id', ''))) = v_answer_value
     ) then
    raise exception 'A resposta escolhida não corresponde ao gabarito armazenado ou às alternativas da questão.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
      from public.study_exam_question_imports import_row
     where import_row.published_question_id = v_question.id
        or (
          import_row.source_document_sha256 = v_question.source_document_sha256
          and import_row.source_page = v_question.source_page
          and import_row.source_question_number = v_question.source_question_number
        )
  ) then
    raise exception 'Já existe uma importação vinculada à questão ou à mesma localização documental.'
      using errcode = '23505';
  end if;

  v_fingerprint := public.fingerprint_official_exam_question(
    v_question.prompt,
    v_question.options
  );

  if coalesce(v_fingerprint, '') !~ '^[0-9a-f]{64}$'
     or exists (
       select 1
         from public.study_exam_question_imports import_row
        where import_row.board = v_question.board
          and import_row.exam_name = v_question.exam_name
          and import_row.exam_year = v_question.exam_year
          and import_row.fingerprint = v_fingerprint
     )
     or exists (
       select 1
         from public.study_questions other_question
        where other_question.id <> v_question.id
          and other_question.origin = 'exam_import'
          and other_question.source_fingerprint = v_fingerprint
     ) then
    raise exception 'A fingerprint calculada é inválida ou já pertence a outra questão oficial.'
      using errcode = '23505';
  end if;

  -- The pending manifest is created first because the existing question UPDATE
  -- policy requires a matching pending/quarantined manifest in this transaction.
  insert into public.study_exam_question_imports (
    board,
    exam_name,
    exam_year,
    discipline,
    topic,
    difficulty,
    question_format,
    source_url,
    exam_pdf_url,
    source_document_sha256,
    source_page,
    source_question_number,
    prompt,
    options,
    suggested_answer,
    fingerprint,
    rights_basis,
    official_release_verified,
    rights_holder,
    license_proof_url,
    source_license,
    source_attribution,
    source_restrictions,
    rights_review_status,
    status,
    review_notes,
    created_by,
    published_question_id,
    gabarito_source_url,
    gabarito_document_sha256,
    source_page_image_path
  ) values (
    v_question.board,
    v_question.exam_name,
    v_question.exam_year,
    v_question.discipline,
    v_question.topic,
    case
      when v_question.difficulty in ('Fácil', 'Intermediária', 'Avançada')
        then v_question.difficulty
      else 'Intermediária'
    end,
    'multiple_choice',
    p_source_landing_url,
    v_question.source_url,
    lower(v_question.source_document_sha256),
    v_question.source_page,
    v_question.source_question_number,
    v_question.prompt,
    v_question.options,
    v_answer_value,
    v_fingerprint,
    'official_publication',
    true,
    nullif(v_question.rights_holder, ''),
    v_question.license_proof_url,
    v_question.source_license,
    v_question.source_attribution,
    'Reconciliado por revisão humana a partir do PDF oficial, gabarito definitivo e fundamento de direitos registrados no evento de aprovação.',
    'not_reviewed',
    'pending',
    left(btrim(p_review_notes), 4000),
    auth.uid(),
    v_question.id,
    p_gabarito_source_url,
    lower(p_gabarito_document_sha256),
    v_question.source_page_image_path
  )
  returning id into v_import_id;

  -- The fingerprint is derived from the preserved question and options.
  -- A version snapshot is automatically recorded because the published row changes.
  perform set_config(
    'editalradar.question_change_reason',
    'Reconciliação auditável da proveniência documental da questão oficial #' ||
      v_question.id::text ||
      ': preenchimento exclusivo do fingerprint a partir do conteúdo já armazenado, sem alteração do enunciado, alternativas, gabarito, explicação ou publicação.',
    true
  );

  update public.study_questions
     set source_fingerprint = v_fingerprint,
         updated_at = v_now
   where id = v_question.id;

  if not found then
    raise exception 'A questão deixou de existir durante a reconciliação.'
      using errcode = '23503';
  end if;

  perform set_config('editalradar.official_import_write', '', true);
  perform set_config('editalradar.question_change_reason', '', true);

  select version_row.id, version_row.version_number
    into v_question_version_id, v_question_version_number
    from public.study_question_versions version_row
   where version_row.question_id = v_question.id
     and version_row.transaction_id = pg_catalog.pg_current_xact_id();

  if v_question_version_id is null then
    raise exception 'O snapshot imutável da questão publicada não foi registrado.'
      using errcode = '23514';
  end if;

  v_content_payload := jsonb_build_object(
    'reconciliationType', 'published-orphan-provenance',
    'questionId', v_question.id,
    'importId', v_import_id,
    'sourceLandingUrl', p_source_landing_url,
    'sourceDocumentUrl', v_question.source_url,
    'sourceDocumentSha256', lower(v_question.source_document_sha256),
    'sourcePage', v_question.source_page,
    'sourceQuestionNumber', v_question.source_question_number,
    'answerKeyUrl', p_gabarito_source_url,
    'answerKeySha256', lower(p_gabarito_document_sha256),
    'originalExtractionFingerprint', v_fingerprint,
    'correctedFingerprint', v_fingerprint,
    'fingerprintDerivation', 'computed-from-preserved-question-prompt-and-options-before-reconciliation',
    'answer', v_answer_value,
    'explanation', v_answer.explanation,
    'rightsBasis', 'official_publication',
    'rightsReviewStatus', 'accepted',
    'officialReleaseVerified', true,
    'questionVersionId', v_question_version_id,
    'questionVersionNumber', v_question_version_number,
    'reviewNotes', btrim(p_review_notes),
    'reviewedBy', auth.uid(),
    'reviewedAt', v_now
  );
  v_content_json := v_content_payload::text;
  v_content_sha256 := encode(
    extensions.digest(convert_to(v_content_json, 'UTF8'), 'sha256'),
    'hex'
  );

  insert into public.study_exam_question_import_approval_events (
    import_id,
    question_id,
    actor_id,
    source_document_sha256,
    source_page,
    source_question_number,
    board,
    exam_name,
    exam_year,
    answer_key_source_url,
    answer_key_document_sha256,
    original_extraction_fingerprint,
    corrected_fingerprint,
    content_json,
    content_sha256,
    content_payload,
    review_notes,
    created_at
  ) values (
    v_import_id,
    v_question.id,
    auth.uid(),
    lower(v_question.source_document_sha256),
    v_question.source_page,
    v_question.source_question_number,
    v_question.board,
    v_question.exam_name,
    v_question.exam_year,
    p_gabarito_source_url,
    lower(p_gabarito_document_sha256),
    v_fingerprint,
    v_fingerprint,
    v_content_json,
    v_content_sha256,
    v_content_payload,
    btrim(p_review_notes),
    v_now
  )
  returning id into v_event_id;

  update public.study_exam_question_imports
     set rights_review_status = 'accepted',
         status = 'published',
         reviewed_by = auth.uid(),
         reviewed_at = v_now,
         review_notes = left(btrim(p_review_notes), 4000),
         updated_at = v_now
   where id = v_import_id
     and status = 'pending';

  if not found then
    raise exception 'O manifesto deixou de estar pendente durante a reconciliação.'
      using errcode = '23514';
  end if;

  return jsonb_build_object(
    'question_id', v_question.id,
    'import_id', v_import_id,
    'approval_event_id', v_event_id,
    'question_version_id', v_question_version_id,
    'fingerprint', v_fingerprint,
    'published', true,
    'question_content_changed', false
  );
end;
$reconcile$;

revoke all on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) from public, anon;

grant execute on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) to authenticated;

comment on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) is
'Atomically reconciles an already-published admin-approved official question without an import manifest. Requires verified PDFs, exact stored-answer match, admin attestation and immutable approval/version events; never changes question text, options, answer, explanation or published status.';
 then
    raise exception 'A resposta do gabarito definitivo precisa identificar uma alternativa entre A e F.'
      using errcode = '22023';
  end if;

  -- FOR UPDATE must satisfy the existing exam_import UPDATE policy's USING
  -- expression. Scope that context only around the locked question read and
  -- the later linked-manifest update in this transaction.
  perform set_config('editalradar.official_import_write', 'approval', true);

  select *
    into v_question
    from public.study_questions
   where id = p_question_id
     and origin = 'exam_import'
     and published is true
     and review_status = 'admin_approved'
     and license_status = 'official_publication'
     and rights_basis = 'official_publication'
   for update;

  if not found then
    raise exception 'A questão não existe ou não é uma questão oficial já publicada e aprovada.'
      using errcode = 'P0002';
  end if;

  if v_question.source_fingerprint is not null then
    raise exception 'A questão já possui fingerprint; esta operação aceita somente registros órfãos sem fingerprint.'
      using errcode = '23514';
  end if;

  if v_question.source_document_sha256 is null
     or v_question.source_document_sha256 !~ '^[0-9a-f]{64}$'
     or lower(v_question.source_document_sha256) is distinct from lower(p_exam_pdf_sha256)
     or v_question.source_page is null
     or v_question.source_page < 1
     or v_question.source_question_number is null
     or v_question.source_question_number < 1
     or coalesce(v_question.source_url, '') !~ '^https://'
     or char_length(btrim(coalesce(v_question.prompt, ''))) < 20
     or jsonb_typeof(v_question.options) is distinct from 'array'
     or jsonb_array_length(v_question.options) not between 2 and 6
     or char_length(btrim(coalesce(v_question.explanation, ''))) = 0 then
    raise exception 'A questão armazenada não possui conteúdo, localização ou hash de prova suficientes para reconciliação.'
      using errcode = '23514';
  end if;

  v_exam_host := lower(substring(v_question.source_url from '^https://([^/:?#]+)'));
  v_landing_host := lower(substring(p_source_landing_url from '^https://([^/:?#]+)'));
  v_gabarito_host := lower(substring(p_gabarito_source_url from '^https://([^/:?#]+)'));

  if v_exam_host is null
     or v_landing_host is distinct from v_exam_host
     or v_gabarito_host is distinct from v_exam_host
     or v_exam_host like '%@%'
     or not (
       v_exam_host ~ '\.(gov|jus|leg|mp|mil|def)\.br$'
       or v_exam_host = any(array[
         'cebraspe.org.br',
         'igeduc.selecao.net.br',
         'igeduc.org.br',
         'ibfc.org.br',
         'quadrix.org.br',
         'fundacaolasalle.org.br',
         'fgv.br',
         'concursosfcc.com.br',
         'fcc.org.br',
         'vunesp.com.br',
         'institutoaocp.org.br',
         'cesgranrio.org.br',
         'inbraedem.selecao.net.br',
         'anexos-r2.selecao.net.br',
         'ifg.edu.br',
         'idecan.org.br',
         'iades.com.br',
         'fepese.org.br',
         'fundatec.org.br',
         'consulplan.net',
         'institutolegalle.org.br',
         'legalleconcursos.com.br'
       ])
       or v_exam_host like '%.fgv.br'
       or v_exam_host like '%.cebraspe.org.br'
       or v_exam_host like '%.vunesp.com.br'
       or v_exam_host like '%.ibfc.org.br'
       or v_exam_host like '%.quadrix.org.br'
       or v_exam_host like '%.fundatec.org.br'
       or v_exam_host like '%.cesgranrio.org.br'
     ) then
    raise exception 'A página, a prova e o gabarito precisam estar no mesmo domínio oficial reconhecido.'
      using errcode = '22023';
  end if;

  select *
    into v_answer
    from public.study_question_answers
   where question_id = v_question.id
   for update;

  if not found
     or lower(btrim(v_answer.answer)) is distinct from v_answer_value
     or char_length(btrim(coalesce(v_answer.explanation, ''))) = 0
     or not exists (
       select 1
         from jsonb_array_elements(v_question.options) option_row(value)
        where lower(btrim(coalesce(option_row.value ->> 'id', ''))) = v_answer_value
     ) then
    raise exception 'A resposta escolhida não corresponde ao gabarito armazenado ou às alternativas da questão.'
      using errcode = '23514';
  end if;

  if exists (
    select 1
      from public.study_exam_question_imports import_row
     where import_row.published_question_id = v_question.id
        or (
          import_row.source_document_sha256 = v_question.source_document_sha256
          and import_row.source_page = v_question.source_page
          and import_row.source_question_number = v_question.source_question_number
        )
  ) then
    raise exception 'Já existe uma importação vinculada à questão ou à mesma localização documental.'
      using errcode = '23505';
  end if;

  v_fingerprint := public.fingerprint_official_exam_question(
    v_question.prompt,
    v_question.options
  );

  if coalesce(v_fingerprint, '') !~ '^[0-9a-f]{64}$'
     or exists (
       select 1
         from public.study_exam_question_imports import_row
        where import_row.board = v_question.board
          and import_row.exam_name = v_question.exam_name
          and import_row.exam_year = v_question.exam_year
          and import_row.fingerprint = v_fingerprint
     )
     or exists (
       select 1
         from public.study_questions other_question
        where other_question.id <> v_question.id
          and other_question.origin = 'exam_import'
          and other_question.source_fingerprint = v_fingerprint
     ) then
    raise exception 'A fingerprint calculada é inválida ou já pertence a outra questão oficial.'
      using errcode = '23505';
  end if;

  -- The pending manifest is created first because the existing question UPDATE
  -- policy requires a matching pending/quarantined manifest in this transaction.
  insert into public.study_exam_question_imports (
    board,
    exam_name,
    exam_year,
    discipline,
    topic,
    difficulty,
    question_format,
    source_url,
    exam_pdf_url,
    source_document_sha256,
    source_page,
    source_question_number,
    prompt,
    options,
    suggested_answer,
    fingerprint,
    rights_basis,
    official_release_verified,
    rights_holder,
    license_proof_url,
    source_license,
    source_attribution,
    source_restrictions,
    rights_review_status,
    status,
    review_notes,
    created_by,
    published_question_id,
    gabarito_source_url,
    gabarito_document_sha256,
    source_page_image_path
  ) values (
    v_question.board,
    v_question.exam_name,
    v_question.exam_year,
    v_question.discipline,
    v_question.topic,
    case
      when v_question.difficulty in ('Fácil', 'Intermediária', 'Avançada')
        then v_question.difficulty
      else 'Intermediária'
    end,
    'multiple_choice',
    p_source_landing_url,
    v_question.source_url,
    lower(v_question.source_document_sha256),
    v_question.source_page,
    v_question.source_question_number,
    v_question.prompt,
    v_question.options,
    v_answer_value,
    v_fingerprint,
    'official_publication',
    true,
    nullif(v_question.rights_holder, ''),
    v_question.license_proof_url,
    v_question.source_license,
    v_question.source_attribution,
    'Reconciliado por revisão humana a partir do PDF oficial, gabarito definitivo e fundamento de direitos registrados no evento de aprovação.',
    'not_reviewed',
    'pending',
    left(btrim(p_review_notes), 4000),
    auth.uid(),
    v_question.id,
    p_gabarito_source_url,
    lower(p_gabarito_document_sha256),
    v_question.source_page_image_path
  )
  returning id into v_import_id;

  -- The fingerprint is derived from the preserved question and options.
  -- A version snapshot is automatically recorded because the published row changes.
  perform set_config(
    'editalradar.question_change_reason',
    'Reconciliação auditável da proveniência documental da questão oficial #' ||
      v_question.id::text ||
      ': preenchimento exclusivo do fingerprint a partir do conteúdo já armazenado, sem alteração do enunciado, alternativas, gabarito, explicação ou publicação.',
    true
  );

  update public.study_questions
     set source_fingerprint = v_fingerprint,
         updated_at = v_now
   where id = v_question.id;

  if not found then
    raise exception 'A questão deixou de existir durante a reconciliação.'
      using errcode = '23503';
  end if;

  perform set_config('editalradar.official_import_write', '', true);
  perform set_config('editalradar.question_change_reason', '', true);

  select version_row.id, version_row.version_number
    into v_question_version_id, v_question_version_number
    from public.study_question_versions version_row
   where version_row.question_id = v_question.id
     and version_row.transaction_id = pg_catalog.pg_current_xact_id();

  if v_question_version_id is null then
    raise exception 'O snapshot imutável da questão publicada não foi registrado.'
      using errcode = '23514';
  end if;

  v_content_payload := jsonb_build_object(
    'reconciliationType', 'published-orphan-provenance',
    'questionId', v_question.id,
    'importId', v_import_id,
    'sourceLandingUrl', p_source_landing_url,
    'sourceDocumentUrl', v_question.source_url,
    'sourceDocumentSha256', lower(v_question.source_document_sha256),
    'sourcePage', v_question.source_page,
    'sourceQuestionNumber', v_question.source_question_number,
    'answerKeyUrl', p_gabarito_source_url,
    'answerKeySha256', lower(p_gabarito_document_sha256),
    'originalExtractionFingerprint', v_fingerprint,
    'correctedFingerprint', v_fingerprint,
    'fingerprintDerivation', 'computed-from-preserved-question-prompt-and-options-before-reconciliation',
    'answer', v_answer_value,
    'explanation', v_answer.explanation,
    'rightsBasis', 'official_publication',
    'rightsReviewStatus', 'accepted',
    'officialReleaseVerified', true,
    'questionVersionId', v_question_version_id,
    'questionVersionNumber', v_question_version_number,
    'reviewNotes', btrim(p_review_notes),
    'reviewedBy', auth.uid(),
    'reviewedAt', v_now
  );
  v_content_json := v_content_payload::text;
  v_content_sha256 := encode(
    extensions.digest(convert_to(v_content_json, 'UTF8'), 'sha256'),
    'hex'
  );

  insert into public.study_exam_question_import_approval_events (
    import_id,
    question_id,
    actor_id,
    source_document_sha256,
    source_page,
    source_question_number,
    board,
    exam_name,
    exam_year,
    answer_key_source_url,
    answer_key_document_sha256,
    original_extraction_fingerprint,
    corrected_fingerprint,
    content_json,
    content_sha256,
    content_payload,
    review_notes,
    created_at
  ) values (
    v_import_id,
    v_question.id,
    auth.uid(),
    lower(v_question.source_document_sha256),
    v_question.source_page,
    v_question.source_question_number,
    v_question.board,
    v_question.exam_name,
    v_question.exam_year,
    p_gabarito_source_url,
    lower(p_gabarito_document_sha256),
    v_fingerprint,
    v_fingerprint,
    v_content_json,
    v_content_sha256,
    v_content_payload,
    btrim(p_review_notes),
    v_now
  )
  returning id into v_event_id;

  update public.study_exam_question_imports
     set rights_review_status = 'accepted',
         status = 'published',
         reviewed_by = auth.uid(),
         reviewed_at = v_now,
         review_notes = left(btrim(p_review_notes), 4000),
         updated_at = v_now
   where id = v_import_id
     and status = 'pending';

  if not found then
    raise exception 'O manifesto deixou de estar pendente durante a reconciliação.'
      using errcode = '23514';
  end if;

  return jsonb_build_object(
    'question_id', v_question.id,
    'import_id', v_import_id,
    'approval_event_id', v_event_id,
    'question_version_id', v_question_version_id,
    'fingerprint', v_fingerprint,
    'published', true,
    'question_content_changed', false
  );
end;
$reconcile$;

revoke all on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) from public, anon;

grant execute on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) to authenticated;

comment on function public.reconcile_published_official_exam_question_provenance(
    bigint, text, text, text, text, text, text, boolean
) is
'Atomically reconciles an already-published admin-approved official question without an import manifest. Requires verified PDFs, exact stored-answer match, admin attestation and immutable approval/version events; never changes question text, options, answer, explanation or published status.';
