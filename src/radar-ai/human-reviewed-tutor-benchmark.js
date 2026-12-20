import { createHash } from "node:crypto";
import { canonicalJson, hashSourceSnapshot } from "./source-snapshot.js";

export function hashTutorResponse(response) {
  return createHash("sha256").update(canonicalJson(response)).digest("hex");
}

const REQUIRED_REVIEWER_ROLES = [
  "subject-matter-expert",
  "pedagogical-reviewer",
];
const CRITERIA = [
  "transcriptionFaithful",
  "answerKeyCorrect",
  "explanationFaithful",
  "distractorsValid",
  "classificationCorrect",
];
const DIMENSIONS = ["discipline", "topic", "difficulty", "examBoard"];
const SHA256 = /^[a-f0-9]{64}$/i;
const RFC3339_TIMESTAMP = new RegExp(
  [
    "^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])T",
    "([01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d",
    "(?:[.]\\d+)?(?:Z|[+-](?:[01]\\d|2[0-3]):[0-5]\\d)$",
  ].join(""),
);

function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isValidHttpsUrl(value) {
  if (!isNonEmpty(value)) return false;

  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      isNonEmpty(url.hostname) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}

function isValidTimestamp(value) {
  if (!isNonEmpty(value) || !RFC3339_TIMESTAMP.test(value)) {
    return false;
  }

  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ];

  return (
    year > 0 &&
    day <= daysInMonth[month - 1] &&
    Number.isFinite(Date.parse(value))
  );
}

function sourceQuestionKey(testCase) {
  const source = testCase?.source;
  if (
    !SHA256.test(String(source?.documentSha256 ?? "")) ||
    !Number.isInteger(source?.page) ||
    source.page < 1 ||
    !Number.isInteger(source?.questionNumber) ||
    source.questionNumber < 1
  ) {
    return null;
  }

  return [
    String(source.documentSha256).toLowerCase(),
    source.page,
    source.questionNumber,
  ].join(":");
}

function validateCase(testCase) {
  const errors = [];
  if (!isNonEmpty(testCase?.id)) errors.push("missing-id");

  const source = testCase?.source ?? {};
  if (source.officialPdf !== true)
    errors.push("source-not-confirmed-official-pdf");
  if (!isValidHttpsUrl(source.url)) errors.push("invalid-source-url");
  if (!SHA256.test(String(source.documentSha256 ?? "")))
    errors.push("invalid-source-document-sha256");
  if (!Number.isInteger(source.page) || source.page < 1)
    errors.push("invalid-source-page");
  if (!Number.isInteger(source.questionNumber) || source.questionNumber < 1)
    errors.push("invalid-source-question-number");
  if (!isValidHttpsUrl(source.answerKeyUrl))
    errors.push("invalid-answer-key-url");
  if (!SHA256.test(String(source.answerKeySha256 ?? "")))
    errors.push("invalid-answer-key-sha256");
  if (source.rightsBasis !== "official_publication")
    errors.push("source-rights-basis-not-accepted");
  if (source.rightsReviewStatus !== "accepted")
    errors.push("source-rights-review-not-accepted");
  if (source.officialReleaseVerified !== true)
    errors.push("official-release-not-verified");

  const question = testCase?.question ?? {};
  if (!isNonEmpty(question.prompt))
    errors.push("missing-official-question-prompt");
  const options = Array.isArray(question.options) ? question.options : [];
  const optionIds = options.map((option) =>
    String(option?.id ?? "")
      .trim()
      .toLowerCase(),
  );
  const validOptions =
    options.length >= 2 &&
    options.length <= 6 &&
    options.every(
      (option) => isNonEmpty(option?.id) && isNonEmpty(option?.text),
    ) &&
    new Set(optionIds).size === optionIds.length;
  if (!validOptions) errors.push("invalid-official-question-options");
  const goldAnswer = testCase?.goldAnswerKey ?? {};
  const answer = String(goldAnswer.answer ?? "")
    .trim()
    .toLowerCase();
  if (
    !/^[a-f]$/i.test(answer) ||
    optionIds.filter((id) => id === answer).length !== 1
  ) {
    errors.push("gold-answer-not-present-in-options");
  }
  if (
    goldAnswer.sourceUrl !== source.answerKeyUrl ||
    String(goldAnswer.documentSha256 ?? "").toLowerCase() !==
      String(source.answerKeySha256 ?? "").toLowerCase()
  ) {
    errors.push("gold-answer-key-provenance-mismatch");
  }

  const response = testCase?.tutorResponse;
  if (!response || typeof response !== "object" || !isNonEmpty(response.text)) {
    errors.push("missing-tutor-response");
  }
  const responseMetadata = testCase?.tutorResponseMetadata ?? {};
  if (!isNonEmpty(responseMetadata.model)) errors.push("missing-tutor-model");
  if (!isNonEmpty(responseMetadata.promptVersion))
    errors.push("missing-tutor-prompt-version");
  if (!isValidTimestamp(responseMetadata.generatedAt))
    errors.push("invalid-tutor-generated-at");
  if (!SHA256.test(String(responseMetadata.responseSha256 ?? "")))
    errors.push("invalid-tutor-response-sha256");
  else if (response) {
    try {
      if (
        hashTutorResponse(response) !==
        responseMetadata.responseSha256.toLowerCase()
      ) {
        errors.push("tutor-response-sha256-mismatch");
      }
    } catch {
      errors.push("invalid-tutor-response-json");
    }
  }
  const sourceSnapshot = testCase?.sourceSnapshot;
  const expectedSnapshotHash = String(
    testCase?.sourceSnapshotSha256 ?? "",
  ).toLowerCase();
  let snapshotContentMatches = false;
  let snapshotHashMatches = false;
  try {
    if (sourceSnapshot && typeof sourceSnapshot === "object") {
      snapshotContentMatches =
        canonicalJson(sourceSnapshot.source ?? null) ===
          canonicalJson(source) &&
        canonicalJson(sourceSnapshot.question ?? null) ===
          canonicalJson(question);
      snapshotHashMatches =
        hashSourceSnapshot(sourceSnapshot) === expectedSnapshotHash;
    }
  } catch {
    errors.push("invalid-tutor-source-snapshot-json");
  }
  if (
    !snapshotContentMatches &&
    !errors.includes("invalid-tutor-source-snapshot-json")
  ) {
    errors.push("tutor-source-snapshot-content-mismatch");
  }
  if (
    !SHA256.test(expectedSnapshotHash) ||
    !SHA256.test(String(responseMetadata.sourceSnapshotSha256 ?? "")) ||
    expectedSnapshotHash !==
      String(responseMetadata.sourceSnapshotSha256 ?? "").toLowerCase() ||
    (sourceSnapshot && !snapshotHashMatches)
  ) {
    errors.push("tutor-source-snapshot-sha256-mismatch");
  }

  const reviewers = Array.isArray(testCase?.reviewers)
    ? testCase.reviewers
    : [];
  const selected = {};
  for (const role of REQUIRED_REVIEWER_ROLES) {
    const roleReviewers = reviewers.filter((item) => item?.role === role);
    if (roleReviewers.length > 1) {
      errors.push(`duplicate-${role}-reviews`);
      continue;
    }
    const reviewer = roleReviewers[0];
    if (
      !reviewer ||
      !isNonEmpty(reviewer.reviewerId) ||
      !isValidTimestamp(reviewer.reviewedAt)
    ) {
      errors.push(`missing-valid-${role}-review`);
      continue;
    }
    if (
      isValidTimestamp(responseMetadata.generatedAt) &&
      Date.parse(reviewer.reviewedAt) < Date.parse(responseMetadata.generatedAt)
    ) {
      errors.push(`review-before-tutor-response-${role}`);
    }
    if (
      !SHA256.test(String(reviewer.reviewedResponseSha256 ?? "")) ||
      reviewer.reviewedResponseSha256.toLowerCase() !==
        String(responseMetadata.responseSha256 ?? "").toLowerCase()
    ) {
      errors.push(`reviewed-response-hash-mismatch-${role}`);
    }
    selected[role] = reviewer;
  }
  if (
    selected["subject-matter-expert"] &&
    selected["pedagogical-reviewer"] &&
    selected["subject-matter-expert"].reviewerId.trim() ===
      selected["pedagogical-reviewer"].reviewerId.trim()
  ) {
    errors.push("reviewers-must-be-independent");
  }

  const subjectAssessment = selected["subject-matter-expert"]?.assessment ?? {};
  const pedagogyAssessment = selected["pedagogical-reviewer"]?.assessment ?? {};
  for (const criterion of [
    "transcriptionFaithful",
    "answerKeyCorrect",
    "explanationFaithful",
    "classificationCorrect",
  ]) {
    if (typeof subjectAssessment[criterion] !== "boolean") {
      errors.push(`invalid-subject-matter-assessment-${criterion}`);
    }
  }
  for (const criterion of ["explanationFaithful", "distractorsValid"]) {
    if (typeof pedagogyAssessment[criterion] !== "boolean") {
      errors.push(`invalid-pedagogical-assessment-${criterion}`);
    }
  }
  return { errors, reviewers: selected };
}

function summarize(results) {
  const passed = results.filter((result) => result.passed).length;
  return {
    cases: results.length,
    passed,
    failed: results.length - passed,
    passRate: results.length ? passed / results.length : 0,
  };
}

function groupResults(results, dimension) {
  const groups = new Map();
  for (const result of results) {
    const key = result.dimensions[dimension];
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(result);
  }
  return Object.fromEntries(
    [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b, "pt-BR"))
      .map(([key, group]) => [key, summarize(group)]),
  );
}

/**
 * Scores tutor responses with immutable provenance and independent reviews
 * from subject-matter and pedagogical reviewers.
 * Reviewer identity is an attestation; this function cannot verify it.
 */
export function runHumanReviewedTutorBenchmark(cases = []) {
  if (!Array.isArray(cases))
    throw new TypeError("Benchmark cases must be an array.");

  const results = [];
  const rejectedCases = [];
  const caseIdCounts = new Map();
  const sourceQuestionCounts = new Map();
  for (const testCase of cases) {
    const id = isNonEmpty(testCase?.id) ? testCase.id.trim() : null;
    if (id) caseIdCounts.set(id, (caseIdCounts.get(id) ?? 0) + 1);

    const sourceKey = sourceQuestionKey(testCase);
    if (sourceKey) {
      sourceQuestionCounts.set(
        sourceKey,
        (sourceQuestionCounts.get(sourceKey) ?? 0) + 1,
      );
    }
  }

  for (const testCase of cases) {
    const validation = validateCase(testCase);
    const normalizedId = isNonEmpty(testCase?.id) ? testCase.id.trim() : null;
    if (normalizedId && caseIdCounts.get(normalizedId) > 1) {
      validation.errors.push("duplicate-case-id");
    }
    const sourceKey = sourceQuestionKey(testCase);
    if (sourceKey && sourceQuestionCounts.get(sourceKey) > 1) {
      validation.errors.push("duplicate-source-question");
    }
    if (validation.errors.length) {
      rejectedCases.push({
        id: testCase?.id ?? null,
        errors: validation.errors,
      });
      continue;
    }

    const subject = validation.reviewers["subject-matter-expert"].assessment;
    const pedagogy = validation.reviewers["pedagogical-reviewer"].assessment;
    const criteria = {
      transcriptionFaithful: subject.transcriptionFaithful,
      answerKeyCorrect: subject.answerKeyCorrect,
      explanationFaithful:
        subject.explanationFaithful && pedagogy.explanationFaithful,
      distractorsValid: pedagogy.distractorsValid,
      classificationCorrect: subject.classificationCorrect,
    };
    results.push({
      id: testCase.id,
      passed: Object.values(criteria).every(Boolean),
      criteria,
      reviewerIds: {
        subjectMatter: validation.reviewers["subject-matter-expert"].reviewerId,
        pedagogy: validation.reviewers["pedagogical-reviewer"].reviewerId,
      },
      response: {
        model: testCase.tutorResponseMetadata.model,
        promptVersion: testCase.tutorResponseMetadata.promptVersion,
        generatedAt: testCase.tutorResponseMetadata.generatedAt,
        responseSha256:
          testCase.tutorResponseMetadata.responseSha256.toLowerCase(),
      },
      dimensions: Object.fromEntries(
        DIMENSIONS.map((dimension) => {
          const value = String(testCase.metadata?.[dimension] ?? "").trim();
          return [dimension, value || "Não classificada"];
        }),
      ),
      provenance: {
        sourceUrl: testCase.source.url,
        documentSha256: testCase.source.documentSha256.toLowerCase(),
        answerKeyUrl: testCase.source.answerKeyUrl,
        answerKeySha256: testCase.source.answerKeySha256.toLowerCase(),
        page: testCase.source.page,
        questionNumber: testCase.source.questionNumber,
      },
    });
  }

  const summary = summarize(results);
  const byCriterion = Object.fromEntries(
    CRITERIA.map((criterion) => {
      const passed = results.filter(
        (result) => result.criteria[criterion],
      ).length;
      return [
        criterion,
        {
          passed,
          failed: results.length - passed,
          passRate: results.length ? passed / results.length : 0,
        },
      ];
    }),
  );

  return {
    passed:
      results.length > 0 && rejectedCases.length === 0 && summary.failed === 0,
    metrics: {
      ...summary,
      excluded: rejectedCases.length,
      byCriterion,
      byDimension: Object.fromEntries(
        DIMENSIONS.map((dimension) => [
          dimension,
          groupResults(results, dimension),
        ]),
      ),
    },
    results,
    rejectedCases,
    limitations: [
      "Only cases with separate subject-matter and pedagogical reviewer attestations are scored; reviewer identity is not independently verified by this function.",
      "Both reviewers must attest to the SHA-256 of the exact same immutable tutor response; this function recalculates the response digest and checks the recorded hashes, but cannot authenticate the response origin or reviewer identity.",
      "The explanation criterion must be approved independently by both reviewer roles.",
      "Source URL, PDF hash, page and question number provide traceability metadata; they do not prove that the PDF transcription or answer key is correct.",
      "The benchmark measures human-adjudicated cases in the supplied sample. It is not representative without a documented sampling plan and adequate coverage.",
      "No model is invoked. Results do not establish performance for model versions or prompts that were not evaluated.",
    ],
  };
}
