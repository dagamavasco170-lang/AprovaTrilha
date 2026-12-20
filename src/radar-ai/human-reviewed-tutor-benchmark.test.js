import { describe, expect, it } from "vitest";
import {
  hashTutorResponse,
  runHumanReviewedTutorBenchmark,
} from "./human-reviewed-tutor-benchmark.js";
import { hashSourceSnapshot } from "./source-snapshot.js";

const tutorResponse = {
  text: "Explicação sintética do professor, com raciocínio e análise dos distratores.",
};
const responseHash = hashTutorResponse(tutorResponse);
const validCase = {
  id: "synthetic-case-001",
  source: {
    officialPdf: true,
    url: "https://example.invalid/synthetic-official-exam.pdf",
    documentSha256: "a".repeat(64),
    page: 3,
    questionNumber: 12,
    answerKeyUrl: "https://example.invalid/synthetic-answer-key.pdf",
    answerKeySha256: "b".repeat(64),
    rightsBasis: "official_publication",
    rightsReviewStatus: "accepted",
    officialReleaseVerified: true,
  },
  question: {
    prompt: "Enunciado sintético completo para avaliação do professor.",
    options: [
      { id: "a", text: "Alternativa A." },
      { id: "b", text: "Alternativa B." },
    ],
  },
  goldAnswerKey: {
    answer: "b",
    sourceUrl: "https://example.invalid/synthetic-answer-key.pdf",
    documentSha256: "b".repeat(64),
  },
  tutorResponse,
  tutorResponseMetadata: {
    model: "fixture-model",
    promptVersion: "fixture-prompt-v1",
    generatedAt: "2026-12-01T09:00:00.000Z",
    responseSha256: responseHash,
    sourceSnapshotSha256: "d".repeat(64),
  },
  reviewers: [
    {
      role: "subject-matter-expert",
      reviewerId: "reviewer-law-01",
      reviewedAt: "2026-12-01T10:00:00.000Z",
      reviewedResponseSha256: responseHash,
      assessment: {
        transcriptionFaithful: true,
        answerKeyCorrect: true,
        explanationFaithful: true,
        classificationCorrect: true,
      },
    },
    {
      role: "pedagogical-reviewer",
      reviewerId: "reviewer-ped-01",
      reviewedAt: "2026-12-01T11:00:00.000Z",
      reviewedResponseSha256: responseHash,
      assessment: {
        explanationFaithful: true,
        distractorsValid: true,
      },
    },
  ],
  metadata: {
    discipline: "Direito Constitucional",
    topic: "Administração Pública",
    difficulty: "Média",
    examBoard: "Fixture sintética",
  },
};

validCase.sourceSnapshot = {
  source: validCase.source,
  question: validCase.question,
};
validCase.sourceSnapshotSha256 = hashSourceSnapshot(validCase.sourceSnapshot);
validCase.tutorResponseMetadata.sourceSnapshotSha256 =
  validCase.sourceSnapshotSha256;

describe("human-reviewed tutor benchmark", () => {
  it("rejects a gold answer that does not exist among the official alternatives", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        goldAnswerKey: { ...validCase.goldAnswerKey, answer: "f" },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "gold-answer-not-present-in-options",
    );
  });

  it("rejects duplicate alternative identifiers", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        question: {
          ...validCase.question,
          options: [
            ...validCase.question.options,
            { id: "A", text: "Alternativa duplicada." },
          ],
        },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "invalid-official-question-options",
    );
  });

  it("rejects every case that shares a duplicate identifier", () => {
    const result = runHumanReviewedTutorBenchmark([
      validCase,
      { ...validCase, id: " synthetic-case-001 " },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(2);
    expect(result.results).toHaveLength(0);
    expect(
      result.rejectedCases.every((item) =>
        item.errors.includes("duplicate-case-id"),
      ),
    ).toBe(true);
  });

  it("rejects different case IDs that point to the same official PDF question", () => {
    const result = runHumanReviewedTutorBenchmark([
      validCase,
      {
        ...validCase,
        id: "synthetic-case-002",
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(2);
    expect(
      result.rejectedCases.every((item) =>
        item.errors.includes("duplicate-source-question"),
      ),
    ).toBe(true);
  });

  it("keeps distinct questions from the same official PDF eligible", () => {
    const distinctSource = {
      ...validCase.source,
      questionNumber: 13,
    };
    const distinctSnapshot = {
      ...validCase.sourceSnapshot,
      source: distinctSource,
    };
    const distinctSnapshotSha256 = hashSourceSnapshot(distinctSnapshot);
    const distinctCase = {
      ...validCase,
      id: "synthetic-case-002",
      source: distinctSource,
      sourceSnapshot: distinctSnapshot,
      sourceSnapshotSha256: distinctSnapshotSha256,
      tutorResponseMetadata: {
        ...validCase.tutorResponseMetadata,
        sourceSnapshotSha256: distinctSnapshotSha256,
      },
    };
    const result = runHumanReviewedTutorBenchmark([validCase, distinctCase]);

    expect(result.rejectedCases).toHaveLength(0);
    expect(result.metrics.cases).toBe(2);
  });

  it("rejects tutor responses with values outside canonical JSON without aborting the benchmark", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        tutorResponse: {
          ...validCase.tutorResponse,
          metadata: { unsupported: undefined },
        },
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "invalid-tutor-response-json",
    );
  });

  it("rejects malformed source snapshots without aborting the benchmark", () => {
    const malformedSnapshot = {
      ...validCase.sourceSnapshot,
      question: { ...validCase.question, unsupported: undefined },
    };
    const result = runHumanReviewedTutorBenchmark([
      { ...validCase, sourceSnapshot: malformedSnapshot },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "invalid-tutor-source-snapshot-json",
    );
    expect(result.rejectedCases[0].errors).toContain(
      "tutor-source-snapshot-sha256-mismatch",
    );
  });

  it("recalculates and verifies the canonical source snapshot digest", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        tutorResponseMetadata: {
          ...validCase.tutorResponseMetadata,
          sourceSnapshotSha256: "e".repeat(64),
        },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "tutor-source-snapshot-sha256-mismatch",
    );
  });

  it("rejects a snapshot detached from the question and source metadata", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        sourceSnapshot: {
          ...validCase.sourceSnapshot,
          question: { ...validCase.question, prompt: "Outro enunciado." },
        },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "tutor-source-snapshot-content-mismatch",
    );
  });

  it("scores a real tutor response with independent and criterion-attributed reviews", () => {
    const result = runHumanReviewedTutorBenchmark([validCase]);
    expect(result.passed).toBe(true);
    expect(result.metrics.cases).toBe(1);
    expect(result.metrics.byCriterion.explanationFaithful.passRate).toBe(1);
    expect(
      result.metrics.byDimension.discipline["Direito Constitucional"].cases,
    ).toBe(1);
    expect(result.results[0].response.responseSha256).toBe(responseHash);
  });

  it("excludes a case when no actual tutor response was generated", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        tutorResponse: null,
        tutorResponseMetadata: null,
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.rejectedCases[0].errors).toContain("missing-tutor-response");
  });

  it.each([
    ["timestamp without timezone", "2026-12-01T10:00:00"],
    ["ambiguous date string", "December 1, 2026 10:00:00 UTC"],
    ["impossible calendar date", "2026-02-30T10:00:00.000Z"],
  ])(
    "rejects a non-auditable tutor generation timestamp: %s",
    (_label, generatedAt) => {
      const result = runHumanReviewedTutorBenchmark([
        {
          ...validCase,
          tutorResponseMetadata: {
            ...validCase.tutorResponseMetadata,
            generatedAt,
          },
        },
      ]);

      expect(result.passed).toBe(false);
      expect(result.metrics.cases).toBe(0);
      expect(result.rejectedCases[0].errors).toContain(
        "invalid-tutor-generated-at",
      );
    },
  );

  it("rejects reviewer timestamps without an explicit timezone", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          {
            ...validCase.reviewers[0],
            reviewedAt: "2026-12-01T10:00:00",
          },
          validCase.reviewers[1],
        ],
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "missing-valid-subject-matter-expert-review",
    );
  });

  it("rejects reviewer attestations dated before the tutor response was generated", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          {
            ...validCase.reviewers[0],
            reviewedAt: "2026-12-01T08:59:59.000Z",
          },
          validCase.reviewers[1],
        ],
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "review-before-tutor-response-subject-matter-expert",
    );
  });

  it("requires both reviewers to attest to the same immutable response hash", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          validCase.reviewers[0],
          { ...validCase.reviewers[1], reviewedResponseSha256: "e".repeat(64) },
        ],
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "reviewed-response-hash-mismatch-pedagogical-reviewer",
    );
  });

  it("hashes equivalent tutor response objects independently of property order", () => {
    const reorderedResponse = {
      text: tutorResponse.text,
    };
    const nestedResponse = {
      metadata: { version: 1, language: "pt-BR" },
      text: tutorResponse.text,
    };
    const reorderedNestedResponse = {
      text: tutorResponse.text,
      metadata: { language: "pt-BR", version: 1 },
    };

    expect(hashTutorResponse(reorderedResponse)).toBe(
      hashTutorResponse(tutorResponse),
    );
    expect(hashTutorResponse(nestedResponse)).toBe(
      hashTutorResponse(reorderedNestedResponse),
    );
    expect(hashTutorResponse({ text: "Conteúdo diferente." })).not.toBe(
      hashTutorResponse(tutorResponse),
    );
  });

  it("rejects a tutor response whose content no longer matches its stored hash", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        tutorResponse: {
          ...validCase.tutorResponse,
          text: "Resposta alterada depois da revisão.",
        },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "tutor-response-sha256-mismatch",
    );
  });

  it.each([
    [
      "source URL with embedded credentials",
      "source",
      "https://user:secret@example.invalid/exam.pdf",
    ],
    [
      "answer-key URL with embedded credentials",
      "answerKeyUrl",
      "https://user:secret@example.invalid/key.pdf",
    ],
    ["malformed source URL authority", "source", "https://"],
    ["malformed answer-key URL authority", "answerKeyUrl", "https://"],
  ])("rejects %s", (_label, field, value) => {
    const source = { ...validCase.source };
    if (field === "source") source.url = value;
    else source.answerKeyUrl = value;

    const result = runHumanReviewedTutorBenchmark([{ ...validCase, source }]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      field === "source" ? "invalid-source-url" : "invalid-answer-key-url",
    );
  });

  it("requires an approved official answer-key source", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        source: { ...validCase.source, rightsReviewStatus: "not_reviewed" },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toContain(
      "source-rights-review-not-accepted",
    );
  });

  it("requires both reviewers to approve explanation fidelity", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          validCase.reviewers[0],
          {
            ...validCase.reviewers[1],
            assessment: {
              ...validCase.reviewers[1].assessment,
              explanationFaithful: false,
            },
          },
        ],
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.metrics.byCriterion.explanationFaithful.failed).toBe(1);
  });

  it("fails a case when the subject-matter reviewer finds a transcription mismatch with the official PDF", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          {
            ...validCase.reviewers[0],
            assessment: {
              ...validCase.reviewers[0].assessment,
              transcriptionFaithful: false,
            },
          },
          validCase.reviewers[1],
        ],
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.metrics.byCriterion.transcriptionFaithful.failed).toBe(1);
  });

  it("fails a case when the subject-matter reviewer rejects the answer key", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          {
            ...validCase.reviewers[0],
            assessment: {
              ...validCase.reviewers[0].assessment,
              answerKeyCorrect: false,
            },
          },
          validCase.reviewers[1],
        ],
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.metrics.byCriterion.answerKeyCorrect.failed).toBe(1);
  });

  it("excludes cases without both reviewer roles instead of counting them as passes", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [validCase.reviewers[0]],
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "missing-valid-pedagogical-reviewer-review",
    );
  });

  it("rejects multiple attestations for the same reviewer role", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          ...validCase.reviewers,
          {
            ...validCase.reviewers[0],
            assessment: {
              ...validCase.reviewers[0].assessment,
              answerKeyCorrect: false,
            },
          },
        ],
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "duplicate-subject-matter-expert-reviews",
    );
  });

  it("requires independent reviewers", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          validCase.reviewers[0],
          {
            ...validCase.reviewers[1],
            reviewerId: validCase.reviewers[0].reviewerId,
          },
        ],
      },
    ]);
    expect(result.rejectedCases[0].errors).toContain(
      "reviewers-must-be-independent",
    );
  });

  it("normalizes reviewer identifiers before checking independence", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        reviewers: [
          validCase.reviewers[0],
          {
            ...validCase.reviewers[1],
            reviewerId: ` ${validCase.reviewers[0].reviewerId} `,
          },
        ],
      },
    ]);

    expect(result.passed).toBe(false);
    expect(result.metrics.cases).toBe(0);
    expect(result.metrics.excluded).toBe(1);
    expect(result.rejectedCases[0].errors).toContain(
      "reviewers-must-be-independent",
    );
  });

  it("requires official PDF provenance with a valid hash and page locator", () => {
    const result = runHumanReviewedTutorBenchmark([
      {
        ...validCase,
        source: {
          ...validCase.source,
          officialPdf: false,
          documentSha256: "bad",
          page: 0,
        },
      },
    ]);
    expect(result.passed).toBe(false);
    expect(result.rejectedCases[0].errors).toEqual(
      expect.arrayContaining([
        "source-not-confirmed-official-pdf",
        "invalid-source-document-sha256",
        "invalid-source-page",
      ]),
    );
  });

  it("does not claim reviewer identity or model accuracy was independently verified", () => {
    const result = runHumanReviewedTutorBenchmark([validCase]);
    expect(result.limitations.join(" ")).toContain(
      "identity is not independently verified",
    );
    expect(result.limitations.join(" ")).toContain("No model is invoked");
  });

  it("rejects a non-array input", () => {
    expect(() => runHumanReviewedTutorBenchmark(null)).toThrow(/array/);
  });
});
