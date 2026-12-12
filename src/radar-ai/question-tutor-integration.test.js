import { describe, expect, it } from "vitest";
import {
  buildRadarLearningInsights,
  deriveTopicImportance,
  selectQuestionWithLearningProfile,
  toRadarLearningAttempts,
} from "./question-tutor-integration.js";

const questions = [
  {
    id: "q1",
    discipline: "Português",
    topic: "Crase",
    options: [
      ["A", "a"],
      ["B", "b"],
    ],
    answer: "a",
  },
  {
    id: "q2",
    discipline: "Português",
    topic: "Crase",
    options: [
      ["A", "a"],
      ["B", "b"],
    ],
    answer: "a",
  },
  {
    id: "q3",
    discipline: "Português",
    topic: "Concordância",
    options: [
      ["A", "a"],
      ["B", "b"],
    ],
    answer: "a",
  },
  {
    id: "q4",
    discipline: "Direito",
    topic: "Legalidade",
    options: [
      ["A", "a"],
      ["B", "b"],
    ],
    answer: "a",
  },
];
const attempts = [
  { questionId: "q1", correct: false, at: "2026-11-01T12:00:00Z" },
  { questionId: "q2", correct: false, at: "2026-11-02T12:00:00Z" },
  { questionId: "q1", correct: true, at: "2026-11-03T12:00:00Z" },
];

describe("Radar AI question/tutor integration", () => {
  it("converts question attempts into topic events with stable keys", () => {
    const converted = toRadarLearningAttempts({ attempts, questions });
    expect(converted).toHaveLength(3);
    expect(converted[0]).toMatchObject({
      topicKey: "Português::Crase",
      su