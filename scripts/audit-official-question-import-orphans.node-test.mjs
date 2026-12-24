import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOrphanAudit,
  classifyOrphan,
  escapeMarkdownTableCell,
} from "./audit-official-question-import-orphans.mjs";

const hash = "a".repeat(64);
const orphan = {
  id: 701,
  origin: "exam_import",
  published: false,
  review_status: "manual_review",
  board: "FGV",
  exam_name: "Concurso A",
  exam_year: 2025,
  source_document_sha256: hash,
  source_page: 12,
  source_question_number: 34,
  source_fingerprint: "f".repeat(64),
};

test(
  "classifica candidata única por hash, página e metadados sem autolink",
  () => {
  const imports = [
    {
      id: 81,
      board: "FGV",
      exam_name: "Concurso A",
      exam_year: 2025,
      source_document_sha256: hash,
      source_page: 12,
      source_question_number: 35,
      fingerprint: "e".repeat(64),
      status: "quarantined",
      published_question_id: null,
    },
  ];
  const result = classifyOrphan(orphan, imports, new Set());
  assert.equal(
    result.classification,
    "unique_page_metadata_candidate_requires_pdf_review",
  );
  assert.equal(result.pageCandidateCount, 1);
  assert.equal(result.exactLocatorCandidateCount, 0);
  assert.equal(result.safeToAutolink, false);
});

test("mantém ambígua uma página que contém várias importações", () => {
  const imports = [1, 2].map((id) => ({
    id,
    board: "FGV",
    exam_name: "Concurso A",
    exam_year: 2025,
    source_document_sha256: hash,
    source_page: 12,
    source_question_number: id === 1 ? 33 : 35,
    fingerprint: String(id).repeat(64),
    status: "quarantined",
  }));
  const result = classifyOrphan(orphan, imports, new Set([701]));
  assert.equal(result.classification, "ambiguous_page_metadata_candidates");
  assert.equal(result.metadataCandidateCount, 2);
  assert.equal(result.hasAnswer, true);
  assert.equal(result.safeToAutolink, false);
});

test(
  "não converte número ausente em zero nem cria correspondência exata falsa",
  () => {
  const question = { ...orphan, source_question_number: null };
  const imports = [
    {
      id: 92,
      board: "FGV",
      exam_name: "Concurso A",
      exam_year: 2025,
      source_document_sha256: hash,
      source_page: 12,
      source_question_number: null,
      fingerprint: "9".repeat(64),
      status: "quarantined",
    },
  ];
  const result = classifyOrphan(question, imports, new Set());
  assert.equal(result.sourceQuestionNumber, null);
  assert.equal(result.exactLocatorCandidateCount, 0);
  assert.equal(
    result.classification,
    "unique_page_metadata_candidate_requires_pdf_review",
  );
});

test(
  "recusa candidatas por página quando o número da página está ausente",
  () => {
  const question = { ...orphan, source_page: null };
  const imports = [
    {
      id: 93,
      board: "FGV",
      exam_name: "Concurso A",
      exam_year: 2025,
      source_document_sha256: hash,
      source_page: null,
      source_question_number: 34,
      fingerprint: "8".repeat(64),
      status: "quarantined",
    },
  ];
  const result = classifyOrphan(question, imports, new Set());
  assert.equal(result.sourcePage, null);
  assert.equal(result.pageCandidateCount, 0);
  assert.equal(result.classification, "no_document_page_candidate");
});

test("usa fingerprint antes da comparação por página", () => {
  const imports = [
    {
      id: 90,
      board: "FGV",
      exam_name: "Concurso A",
      exam_year: 2025,
      source_document_sha256: hash,
      source_page: 12,
      source_question_number: 34,
      fingerprint: "f".repeat(64),
      status: "quarantined",
    },
  ];
  const result = classifyOrphan(orphan, imports, new Set());
  assert.equal(
    result.classification,
    "fingerprint_candidate_requires_pdf_review",
  );
  assert.deepEqual(result.fingerprintCandidateImportIds, [90]);
});

test("resume órfãos e não cria associações automáticas", () => {
  const report = buildOrphanAudit(
    [orphan],
    [
      {
        id: 91,
        board: "FGV",
        exam_name: "Concurso B",
        exam_year: 2025,
        source_document_sha256: hash,
        source_page: 12,
        source_question_number: 34,
        fingerprint: "e".repeat(64),
        status: "quarantined",
        published_question_id: null,
      },
    ],
    [],
  );
  assert.equal(report.summary.orphanCount, 1);
  assert.equal(report.summary.missingAnswer, 1);
  assert.equal(report.summary.unpublished, 1);
  assert.equal(report.summary.safeAutomaticAssociations, 0);
});

test("inclui órfã publicada e cruza resposta, aprovação e histórico", () => {
  const publishedOrphan = {
    ...orphan,
    id: 702,
    published: true,
    review_status: "admin_approved",
    source_fingerprint: "b".repeat(64),
  };
  const report = buildOrphanAudit(
    [publishedOrphan],
    [
      {
        id: 92,
        board: "FGV",
        exam_name: "Concurso A",
        exam_year: 2025,
        source_document_sha256: hash,
        source_page: 12,
        source_question_number: 34,
        fingerprint: "b".repeat(64),
        status: "pending",
        published_question_id: null,
      },
    ],
    [{ question_id: 702 }],
    [{ id: 501, question_id: 702, import_id: 92 }],
    [
      { id: 601, question_id: 702, version_number: 1 },
      { id: 602, question_id: 702, version_number: 2 },
    ],
  );

  assert.equal(report.summary.orphanCount, 1);
  assert.equal(report.summary.published, 1);
  assert.equal(report.summary.withAnswer, 1);
  assert.equal(report.summary.withApprovalEvent, 1);
  assert.equal(report.summary.withVersionHistory, 1);
  assert.equal(report.orphans[0].approvalEventIds[0], 501);
  assert.equal(report.orphans[0].latestVersionNumber, 2);
  assert.equal(report.orphans[0].safeToAutolink, false);
});

test("exclui questão que já possui manifesto diretamente vinculado", () => {
  const linkedQuestion = { ...orphan, id: 703 };
  const report = buildOrphanAudit(
    [linkedQuestion],
    [{ id: 93, fingerprint: "x".repeat(64), published_question_id: 703 }],
    [],
  );
  assert.equal(report.summary.orphanCount, 0);
});

test("ignora registros que não são questões oficiais", () => {
  const authoredQuestion = { ...orphan, origin: "ai_generated" };
  const report = buildOrphanAudit([authoredQuestion], [], []);
  assert.equal(report.summary.orphanCount, 0);
});

test(
  "escapa barras invertidas, pipes e quebras de linha em células Markdown",
  () => {
  assert.equal(escapeMarkdownTableCell("A\\B|C\r\nD"), "A\\\\B\\|C D");
});
