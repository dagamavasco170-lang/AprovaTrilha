import { describe, expect, it } from "vitest";
import { normalizeQuestionProgress } from "./question-bank.js";

describe("validação dos resultados de simulados persistidos", () => {
  it("preserva resultados com identificadores e pontuação válidos", () => {
    const result = normalizeQuestionProgress({
      simulations: [
        {
          id: "sim-valid",
          questionIds: ["q1", "q2"],
          correct: 1,
          total: 2,
        },
      ],
    });

    expect(result.simulations).toEqual([
      {
        id: "sim-valid",
        questionIds: ["q1", "q2"],
        correct: 1,
        total: 2,
      },
    ]);
  });

  it("descarta simulados com IDs de questão inválidos ou pontuação impossível", () => {
    const invalidSimulations = [
      { id: "mixed-ids", questionIds: ["q1", null], correct: 1, total: 2 },
      { id: "fractional", questionIds: ["q1"], correct: 0.5, total: 1 },
      { id: "negative-correct", questionIds: ["q1"], correct: -1, total: 1 },
      { id: "negative-total", questionIds: ["q1"], correct: 0, total: -1 },
      { id: "over-total", questionIds: ["q1"], correct: 2, total: 1 },
      { id: "infinite", questionIds: ["q1"], correct: Infinity, total: 1 },
      { id: "not-a-number", questionIds: ["q1"], correct: NaN, total: 1 },
    ];

    expect(
      normalizeQuestionProgress({ simulations: invalidSimulations })
        .simulations,
    ).toEqual([]);
  });
});
