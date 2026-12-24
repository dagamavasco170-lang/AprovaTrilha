#!/usr/bin/env node
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  normalizeSupabaseProjectUrl,
} from "./automatic-official-exam-ingestion.mjs";

const BASE = normalizeSupabaseProjectUrl(process.env.SUPABASE_URL);
const KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "");
const HEADERS = { apikey: KEY, Authorization: "Bearer " + KEY };

function toPositiveInteger(value) {
  if (value === null || value === undefined || String(value).trim() === "") {
    return null;
  }
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : null;
}

export function classifyOrphan(
  question,
  imports,
  answerQuestionIds = new Set(),
  approvalEvents = [],
  versions = [],
) {
  const fingerprint = String(question?.source_fingerprint || "").toLowerCase();
  const hash = String(question?.source_document_sha256 || "").toLowerCase();
  const page = toPositiveInteger(question?.source_page);
  const questionNumber = toPositiveInteger(question?.source_question_number);
  const examYear = toPositiveInteger(question?.exam_year);
  const board = String(question?.board || "").trim();
  const examName = String(question?.exam_name || "").trim();
  const fingerprintCandidates = imports.filter(
    (row) =>
      fingerprint &&
      String(row?.fingerprint || "").toLowerCase() === fingerprint,
  );
  const pageCandidates = imports.filter(
    (row) =>
      hash &&
      /^[a-f0-9]{64}$/.test(hash) &&
      String(row?.source_document_sha256 || "").toLowerCase() === hash &&
      toPositiveInteger(row?.source_page) === page &&
      page !== null,
  );
  const metadataCandidates = pageCandidates.filter(
    (row) =>
      board &&
      String(row?.board || "").trim() === board &&
      examName &&
      String(row?.exam_name || "").trim() === examName &&
      examYear !== null &&
      toPositiveInteger(row?.exam_year) === examYear,
  );
  const exactLocatorCandidates = metadataCandidates.filter(
    (row) =>
      questionNumber !== null &&
      toPositiveInteger(row?.source_question_number) === questionNumber,
  );

  let classification = "no_document_page_candidate";
  if (fingerprintCandidates.length) {
    classification = "fingerprint_candidate_requires_pdf_review";
  } else if (exactLocatorCandidates.length === 1) {
    classification = "unique_exact_locator_candidate_requires_pdf_review";
  } else if (exactLocatorCandidates.length > 1) {
    classification = "multiple_exact_locator_candidates";
  } else if (metadataCandidates.length === 1) {
    classification = "unique_page_metadata_candidate_requires_pdf_review";
  } else if (metadataCandidates.length > 1) {
    classification = "ambiguous_page_metadata_candidates";
  } else if (pageCandidates.length) {
    classification = "page_only_candidate_requires_manual_review";
  }

  const questionId = Number(question.id);
  const questionEvents = approvalEvents.filter(
    (event) => Number(event.question_id) === questionId,
  );
  const questionVersions = versions
    .filter((version) => Number(version.question_id) === questionId)
    .sort((a, b) => Number(a.version_number) - Number(b.version_number));

  return {
    questionId,
    published: question.published === true,
    reviewStatus: question.review_status || null,
    board: question.board,
    examName: question.exam_name,
    examYear,
    sourceDocumentSha256: hash || null,
    sourcePage: page,
    sourceQuestionNumber: questionNumber,
    fingerprint: fingerprint || null,
    hasAnswer: answerQuestionIds.has(questionId),
    approvalEventIds: questionEvents.map((event) => Number(event.id)),
    approvalEventCount: questionEvents.length,
    versionCount: questionVersions.length,
    latestVersionNumber: questionVersions.length
      ? Number(questionVersions[questionVersions.length - 1].version_number)
      : null,
    classification,
    fingerprintCandidateImportIds: fingerprintCandidates.map((row) =>
      Number(row.id),
    ),
    pageCandidateCount: pageCandidates.length,
    metadataCandidateCount: metadataCandidates.length,
    exactLocatorCandidateCount: exactLocatorCandidates.length,
    candidates: metadataCandidates.map((row) => ({
      importId: Number(row.id),
      questionNumber: toPositiveInteger(row.source_question_number),
      status: row.status,
      publishedQuestionId:
        row.published_question_id == null
          ? null
          : Number(row.published_question_id),
    })),
    safeToAutolink: false,
    reviewRequirement:
      "Compare the complete statement, every alternative, page image and official answer key visually against the exact source PDF before creating any association.",
  };
}

export function buildOrphanAudit(
  questions,
  imports,
  answers,
  approvalEvents = [],
  versions = [],
) {
  const answerQuestionIds = new Set(
    (answers || []).map((row) => Number(row.question_id)),
  );
  const linkedQuestionIds = new Set(
    (imports || [])
      .map((row) => toPositiveInteger(row.published_question_id))
      .filter((id) => id !== null),
  );
  const orphans = (questions || [])
    .filter(
      (question) =>
        question.origin === "exam_import" &&
        !linkedQuestionIds.has(Number(question.id)),
    )
    .map((question) =>
      classifyOrphan(
        question,
        imports || [],
        answerQuestionIds,
        approvalEvents,
        versions,
      ),
    )
    .sort((a, b) => a.questionId - b.questionId);

  const summary = {
    orphanCount: orphans.length,
    published: orphans.filter((row) => row.published).length,
    unpublished: orphans.filter((row) => !row.published).length,
    withAnswer: orphans.filter((row) => row.hasAnswer).length,
    missingAnswer: orphans.filter((row) => !row.hasAnswer).length,
    withApprovalEvent: orphans.filter(
      (row) => row.approvalEventCount > 0,
    ).length,
    missingApprovalEvent: orphans.filter(
      (row) => row.approvalEventCount === 0,
    ).length,
    withVersionHistory: orphans.filter(
      (row) => row.versionCount > 0,
    ).length,
    missingVersionHistory: orphans.filter(
      (row) => row.versionCount === 0,
    ).length,
    fingerprintCandidates: orphans.filter(
      (row) => row.fingerprintCandidateImportIds.length,
    ).length,
    pageCandidates: orphans.filter((row) => row.pageCandidateCount > 0).length,
    uniquePageMetadataCandidates: orphans.filter(
      (row) =>
        row.classification ===
        "unique_page_metadata_candidate_requires_pdf_review",
    ).length,
    ambiguousPageMetadataCandidates: orphans.filter(
      (row) => row.classification === "ambiguous_page_metadata_candidates",
    ).length,
    exactLocatorCandidates: orphans.filter(
      (row) => row.exactLocatorCandidateCount > 0,
    ).length,
    safeAutomaticAssociations: 0,
  };
  return { generatedAt: new Date().toISOString(), summary, orphans };
}

async function getAll(resource, orderBy = "id") {
  const rows = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 100000; offset += pageSize) {
    const separator = resource.includes("?") ? "&" : "?";
    const url =
      BASE +
      "/rest/v1/" +
      resource +
      separator +
      "order=" +
      encodeURIComponent(orderBy) +
      ".asc&limit=" +
      pageSize +
      "&offset=" +
      offset;
    const response = await fetch(url, {
      method: "GET",
      headers: { ...HEADERS, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(30000),
    });
    const body = await response.text();
    if (!response.ok) {
      throw new Error(
        "Supabase read HTTP " + response.status + ": " + body.slice(0, 400),
      );
    }
    const page = body ? JSON.parse(body) : [];
    if (!Array.isArray(page)) {
      throw new Error("Resposta REST inesperada; auditoria interrompida.");
    }
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
  throw new Error(
    "Auditoria excedeu o teto de 100.000 linhas; nenhum resultado parcial foi gravado.",
  );
}

export async function runOrphanAudit() {
  if (!BASE || !KEY) {
    throw new Error(
      "Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY para a consulta somente leitura.",
    );
  }
  const [questions, imports, answers, approvalEvents, versions] =
    await Promise.all([
      getAll(
        "study_questions?select=id,origin,published,review_status,board,exam_name,exam_year,source_document_sha256,source_page,source_question_number,source_fingerprint&origin=eq.exam_import",
      ),
      getAll(
        "study_exam_question_imports?select=id,board,exam_name,exam_year,source_document_sha256,source_page,source_question_number,fingerprint,status,published_question_id",
      ),
      getAll("study_question_answers?select=question_id", "question_id"),
      getAll(
        "study_exam_question_import_approval_events?select=id,question_id,import_id,created_at",
      ),
      getAll(
        "study_question_versions?select=id,question_id,version_number,created_at",
      ),
    ]);
  return buildOrphanAudit(
    questions,
    imports,
    answers,
    approvalEvents,
    versions,
  );
}

export function escapeMarkdownTableCell(value) {
  return String(value ?? "")
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/[\r\n]+/g, " ");
}

function markdownReport(report) {
  const lines = [
    "# Auditoria somente leitura — questões oficiais sem manifesto vinculado",
    "",
    "Nenhuma associação, transcrição, alternativa, resposta ou status foi alterado.",
    "",
    "A auditoria considera questões oficiais publicadas e não publicadas sem vínculo direto",
    "em `study_exam_question_imports.published_question_id`. Candidatas por fingerprint",
    "ou localização documental são apenas pistas para revisão humana, nunca prova de identidade.",
    "",
    "## Resumo",
    "",
    ...Object.entries(report.summary).map(
      ([key, value]) => "- " + key + ": " + value,
    ),
    "",
    "## Itens para revisão",
    "",
    "| ID | Publicada | Revisão | Concurso | Página | Nº original | Resposta | Eventos | Versões | Candidatas fingerprint | Candidatas página | Classificação |",
    "|---:|---|---|---|---:|---:|---|---:|---:|---:|---:|---|",
    ...report.orphans.map(
      (row) =>
        "| " +
        [
          row.questionId,
          row.published ? "sim" : "não",
          row.reviewStatus ?? "",
          row.examName ?? "",
          row.sourcePage ?? "",
          row.sourceQuestionNumber ?? "",
          row.hasAnswer ? "sim" : "não",
          row.approvalEventCount,
          row.versionCount,
          row.fingerprintCandidateImportIds.length,
          row.pageCandidateCount,
          row.classification,
        ]
          .map(escapeMarkdownTableCell)
          .join(" | ") +
        " |",
    ),
    "",
    "## Regras de revisão",
    "",
    "- Correspondência por hash, fingerprint, página ou número não comprova fidelidade ao PDF.",
    "- Não associar automaticamente itens com candidatas múltiplas ou número divergente.",
    "- Não completar gabaritos ausentes por contexto, modelo ou padrão de banca.",
    "- Conferir enunciado, todas as alternativas, elementos visuais e gabarito na prova/PDF oficial.",
    "- Ausência de evento ou histórico deve ser investigada; nunca inventar ator ou aprovação retroativa.",
    "",
  ];
  return lines.join("\n");
}

async function main() {
  const report = await runOrphanAudit();
  await mkdir(".cache", { recursive: true });
  await writeFile(
    path.join(".cache", "official-question-orphan-audit.json"),
    JSON.stringify(report, null, 2) + "\n",
    { mode: 0o600 },
  );
  await writeFile(
    path.join(".cache", "official-question-orphan-audit.md"),
    markdownReport(report),
    { mode: 0o600 },
  );
  console.log(JSON.stringify(report.summary, null, 2));
  console.log("Relatórios somente leitura gravados em .cache/official-question-orphan-audit.{json,md}");
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname)
) {
  main().catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
