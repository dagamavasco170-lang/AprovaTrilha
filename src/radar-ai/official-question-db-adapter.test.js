import { describe, expect, it } from "vitest";
import { mapReviewedOfficialQuestion } from "./official-question-db-adapter.js";

const documentHash = "a".repeat(64);
const answerKeyHash = "b".repeat(64);
const options = [
  { id: "A", text: "Primeira alternativa" },
  { id: "B", text: "Segunda alternativa" },
];

function createHumanApproval() {
  const question = {
    id: "question-1",
    origin: "exam_import",
    published: true,
    review_status: "admin_approved",
    source_document_sha256: documentHash,
    source_page: 4,
    source_question_number: 12,
    source_url: "https://cdn.example.org/prova.pdf",
    source_fingerprint: "fingerprint-1",
    discipline: "Direito Administrativo",
    topic: "Atos administrativos",
    board: "Cebraspe",
    exam_name: "Concurso de exemplo",
    exam_year: 2026,
    prompt: "Assinale a alternativa correta.",
    options,
    explanation: "Explicação revisada.",
  };
  const review = {
    status: "published",
    published_question_id: question.id,
    rights_review_status: "accepted",
    rights_basis: "permission_granted",
    reviewed_by: "admin-1",
    reviewed_at: "2026-12-10T10:00:00.000Z",
    source_document_sha256: documentHash,
    source_page: 4,
    source_question_number: 12,
    exam_pdf_url: question.source_url,
    fingerprint: question.source_fingerprint,
    prompt: question.prompt,
    options,
    suggested_answer: "A",
  };
  const answer = { answer: "A", explanation: "Resposta fundamentada." };
  return { question, review, answer };
}

function createMachineApproval() {
  const fixture = createHumanApproval();
  fixture.question.review_status = "auto_approved";
  fixture.review.reviewed_by = null;
  fixture.review.reviewed_at = null;
  fixture.review.auto_reviewed_at = "2026-12-10T10:00:00.000Z";
  fixture.review.auto_validation_score = 100;
  fixture.review.automation_run_id = "run-1";
  fixture.review.rights_basis = "official_publication";
  fixture.review.official_release_verified = true;
  fixture.review.gabarito_source_url = "https://cdn.example.org/gabarito.pdf";
  fixture.review.gabarito_document_sha256 = answerKeyHash;
  fixture.review.auto_validation_evidence = {
    answerKeyType: "official_final",
    sourceHostValidated: true,
    proofUrl: fixture.review.exam_pdf_url,
    answerKeyUrl: fixture.review.gabarito_source_url,
    proofSha256: documentHash,
    answerKeySha256: answerKeyHash,
    gabaritoCoverage: 1,
    checks: {
      completePrompt: true,
      optionsValid: true,
      answerKeyMatches: true,
      parserTextOnly: true,
      textSpacingValid: true,
      noVisualDependency: true,
    },
  };
  fixture.run = { id: "run-1", mode: "publish", status: "completed" };
  return fixture;
}

// Keep the tutor eligibility contract covered for both human and automated approvals.
describe("mapReviewedOfficialQuestion", () => {
  it("maps a linked, human-approved question with matching content and provenance", () => {
    const { question, review, answer } = createHumanApproval();

    expect(mapReviewedOfficialQuestion(question, review, answer)).toMatchObject(
      {
        id: question.id,
        questionVerified: true,
        provenanceVerified: true,
        rightsReviewed: true,
        sourceUrl: question.source_url,
        sourcePage: 4,
        sourceQuestionNumber: 12,
        options: ["Primeira alternativa", "Segunda alternativa"],
        answer: "A",
      },
    );
  });

  it("rejects missing records and questions not linked to the published import", () => {
    const { question, review, answer } = createHumanApproval();

    expect(mapReviewedOfficialQuestion(null, review, answer)).toBeNull();
    expect(mapReviewedOfficialQuestion(question, null, answer)).toBeNull();
    expect(mapReviewedOfficialQuestion(question, review, null)).toBeNull();
    expect(
      mapReviewedOfficialQuestion(
        question,
        { ...review, published_question_id: "another-question" },
        answer,
      ),
    ).toBeNull();
  });

  it.each([
    ["prompt", { prompt: "Enunciado alterado." }],
    ["options", { options: [{ id: "A", text: "Texto alterado" }, options[1]] }],
    ["suggested answer", { suggested_answer: "B" }],
    ["reviewer", { reviewed_by: null }],
    ["review timestamp", { reviewed_at: null }],
    ["rights review", { rights_review_status: "pending" }],
    [
      "official release",
      {
        rights_basis: "official_publication",
        official_release_verified: false,
      },
    ],
  ])("rejects a human approval with mismatched %s", (_label, reviewChanges) => {
    const { question, review, answer } = createHumanApproval();

    expect(
      mapReviewedOfficialQuestion(
        question,
        { ...review, ...reviewChanges },
        answer,
      ),
    ).toBeNull();
  });

  it("rejects mismatched source provenance even when the approval exists", () => {
    const { question, review, answer } = createHumanApproval();

    expect(
      mapReviewedOfficialQuestion(
        { ...question, source_document_sha256: "c".repeat(64) },
        review,
        answer,
      ),
    ).toBeNull();
  });

  it("accepts machine approval only with complete evidence and the matching publish run", () => {
    const { question, review, answer, run } = createMachineApproval();

    expect(
      mapReviewedOfficialQuestion(question, review, answer, run),
    ).toMatchObject({
      id: question.id,
      questionVerified: true,
      provenanceVerified: true,
      rightsReviewed: true,
    });
  });

  it.each([
    ["missing run", null],
    ["wrong run id", { id: "other-run", mode: "publish", status: "completed" }],
    ["non-publish mode", { id: "run-1", mode: "preview", status: "completed" }],
    ["failed run", { id: "run-1", mode: "publish", status: "failed" }],
  ])("rejects machine approval with %s", (_label, run) => {
    const fixture = createMachineApproval();

    expect(
      mapReviewedOfficialQuestion(
        fixture.question,
        fixture.review,
        fixture.answer,
        run,
      ),
    ).toBeNull();
  });

  it.each([
    [
      "incomplete checks",
      {
        checks: {
          ...createMachineApproval().review.auto_validation_evidence.checks,
          noVisualDependency: false,
        },
      },
    ],
    ["unverified answer key", { answerKeyType: "provisional" }],
    ["unvalidated source host", { sourceHostValidated: false }],
    ["incomplete answer-key coverage", { gabaritoCoverage: 0.5 }],
    ["wrong proof hash", { proofSha256: "c".repeat(64) }],
  ])("rejects machine evidence with %s", (_label, evidenceChanges) => {
    const fixture = createMachineApproval();

    expect(
      mapReviewedOfficialQuestion(
        fixture.question,
        {
          ...fixture.review,
          auto_validation_evidence: {
            ...fixture.review.auto_validation_evidence,
            ...evidenceChanges,
          },
        },
        fixture.answer,
        fixture.run,
      ),
    ).toBeNull();
  });
});
