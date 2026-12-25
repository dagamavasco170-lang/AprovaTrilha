import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_QUESTION_NOTE_LENGTH,
  MAX_QUESTION_NOTES,
  mergeQuestionNotes,
  normalizeQuestionNotes,
} from "./question-notes.js";
import {
  loadQuestionProgressWithNotes,
  mergeQuestionProgressWithNotes as mergeQuestionProgress,
  normalizeQuestionProgressWithNotes as normalizeQuestionProgress,
} from "./question-progress-notes.js";
import { questionProgressStorageKey } from "./question-bank.js";
import { mergeLastQuestion, normalizeLastQuestion } from "./question-resume.js";

describe("anotações pessoais por questão", () => {
  beforeEach(() => localStorage.clear());
  it("valida identificadores e datas e limita o texto a 2.000 caracteres", () => {
    const notes = normalizeQuestionNotes([
      {
        questionId: "q1",
        text: "x".repeat(MAX_QUESTION_NOTE_LENGTH + 20),
        updatedAt: "2026-12-25T12:00:00Z",
      },
      { questionId: " ", text: "inválida", updatedAt: "2026-12-25T12:00:00Z" },
      { questionId: "q2", text: "inválida", updatedAt: "data inválida" },
      { questionId: "q3", text: 42, updatedAt: "2026-12-25T12:00:00Z" },
      {
        questionId: "x".repeat(129),
        text: "inválida",
        updatedAt: "2026-12-25T12:00:00Z",
      },
      null,
    ]);

    expect(notes).toHaveLength(1);
    expect(notes[0].questionId).toBe("q1");
    expect(notes[0].text).toHaveLength(MAX_QUESTION_NOTE_LENGTH);
    expect(notes[0].updatedAt).toBe("2026-12-25T12:00:00.000Z");
  });

  it("mantém exclusões como tombstones para não restaurar anotações antigas", () => {
    const merged = mergeQuestionNotes(
      [
        {
          questionId: "q1",
          text: "anotação antiga",
          updatedAt: "2026-12-24T10:00:00Z",
        },
      ],
      [{ questionId: "q1", text: "", updatedAt: "2026-12-25T10:00:00Z" }],
    );

    expect(merged).toEqual([
      { questionId: "q1", text: "", updatedAt: "2026-12-25T10:00:00.000Z" },
    ]);
  });

  it("prefere a versão mais recente e desempata em favor dos dados locais", () => {
    const merged = mergeQuestionNotes(
      [
        {
          questionId: "q1",
          text: "remota recente",
          updatedAt: "2026-12-25T12:00:00Z",
        },
        { questionId: "q2", text: "remota", updatedAt: "2026-12-24T12:00:00Z" },
      ],
      [
        {
          questionId: "q1",
          text: "local antiga",
          updatedAt: "2026-12-25T11:00:00Z",
        },
        {
          questionId: "q2",
          text: "local no mesmo instante",
          updatedAt: "2026-12-24T12:00:00Z",
        },
      ],
    );

    expect(merged).toEqual([
      {
        questionId: "q2",
        text: "local no mesmo instante",
        updatedAt: "2026-12-24T12:00:00.000Z",
      },
      {
        questionId: "q1",
        text: "remota recente",
        updatedAt: "2026-12-25T12:00:00.000Z",
      },
    ]);
  });

  it("mantém somente as 500 anotações mais recentes em ordem determinística", () => {
    const notes = normalizeQuestionNotes(
      Array.from({ length: MAX_QUESTION_NOTES + 25 }, (_, index) => ({
        questionId: "q" + index,
        text: "nota " + index,
        updatedAt: new Date(Date.UTC(2026, 0, 1, 0, index)).toISOString(),
      })),
    );

    expect(notes).toHaveLength(MAX_QUESTION_NOTES);
    expect(notes[0].questionId).toBe("q25");
    expect(notes.at(-1).questionId).toBe("q524");
  });

  it("preserva anotações ao normalizar e mesclar o progresso sem mudar o formato vazio antigo", () => {
    expect(normalizeQuestionProgress(null)).toEqual({
      attempts: [],
      saved: [],
      simulations: [],
    });

    const note = {
      questionId: "q1",
      text: "Rever o conceito antes do simulado.",
      updatedAt: "2026-12-25T12:00:00Z",
    };
    const normalized = normalizeQuestionProgress({ notes: [note] });
    expect(normalized.notes).toEqual([
      { ...note, updatedAt: "2026-12-25T12:00:00.000Z" },
    ]);

    const merged = mergeQuestionProgress(
      {
        notes: [
          { ...note, text: "versão remota", updatedAt: "2026-12-25T11:00:00Z" },
        ],
      },
      { notes: [note] },
    );
    expect(merged.notes).toEqual(normalized.notes);
  });
  it("recupera anotações locais sem misturar contas nem perder o histórico", () => {
    localStorage.setItem(
      questionProgressStorageKey("user-1"),
      JSON.stringify({
        attempts: [
          {
            questionId: "q1",
            answer: "a",
            correct: false,
            at: "2026-12-25T10:00:00Z",
          },
        ],
        saved: ["q1"],
        notes: [
          {
            questionId: "q1",
            text: "Rever o fundamento.",
            updatedAt: "2026-12-25T11:00:00Z",
          },
        ],
      }),
    );

    const restored = loadQuestionProgressWithNotes("user-1");
    expect(restored.attempts).toHaveLength(1);
    expect(restored.saved).toEqual(["q1"]);
    expect(restored.notes).toEqual([
      {
        questionId: "q1",
        text: "Rever o fundamento.",
        updatedAt: "2026-12-25T11:00:00.000Z",
      },
    ]);
    expect(loadQuestionProgressWithNotes("user-2")).toEqual({
      attempts: [],
      saved: [],
      simulations: [],
    });
  });
  describe("retomada da última questão", () => {
    it("valida o identificador e a data armazenados", () => {
      expect(
        normalizeLastQuestion({
          questionId: " q1 ",
          updatedAt: "2026-12-25T12:00:00Z",
        }),
      ).toEqual({
        questionId: "q1",
        updatedAt: "2026-12-25T12:00:00.000Z",
      });
      expect(
        normalizeLastQuestion({
          questionId: "x".repeat(129),
          updatedAt: "2026-12-25T12:00:00Z",
        }),
      ).toBeNull();
      expect(
        normalizeLastQuestion({
          questionId: "q1",
          updatedAt: "data inválida",
        }),
      ).toBeNull();
    });

    it("mantém a questão mais recente e resolve empates deterministicamente", () => {
      const remote = {
        questionId: "q1",
        updatedAt: "2026-12-25T10:00:00Z",
      };
      const local = {
        questionId: "q2",
        updatedAt: "2026-12-25T11:00:00Z",
      };
      expect(mergeLastQuestion(remote, local)).toEqual({
        questionId: "q2",
        updatedAt: "2026-12-25T11:00:00.000Z",
      });

      const tiedRemote = {
        questionId: "q1",
        updatedAt: "2026-12-25T12:00:00Z",
      };
      const tiedLocal = {
        questionId: "q2",
        updatedAt: "2026-12-25T12:00:00Z",
      };
      expect(mergeLastQuestion(tiedRemote, tiedLocal)).toEqual(
        mergeLastQuestion(tiedLocal, tiedRemote),
      );
    });

    it("preserva a última questão no armazenamento local sem misturar contas", () => {
      const lastQuestion = {
        questionId: "q1",
        updatedAt: "2026-12-25T12:00:00Z",
      };
      localStorage.setItem(
        questionProgressStorageKey("user-1"),
        JSON.stringify({ lastQuestion }),
      );

      expect(loadQuestionProgressWithNotes("user-1").lastQuestion).toEqual({
        questionId: "q1",
        updatedAt: "2026-12-25T12:00:00.000Z",
      });
      expect(
        loadQuestionProgressWithNotes("user-2").lastQuestion,
      ).toBeUndefined();
    });
  });

  it("preserva a última questão mais recente ao mesclar o progresso remoto e local", () => {
    const remote = {
      attempts: [],
      saved: [],
      simulations: [],
      lastQuestion: {
        questionId: "remote-question",
        updatedAt: "2026-12-25T10:00:00Z",
      },
    };
    const local = {
      attempts: [],
      saved: [],
      simulations: [],
      lastQuestion: {
        questionId: "local-question",
        updatedAt: "2026-12-25T11:00:00Z",
      },
    };

    expect(mergeQuestionProgress(remote, local).lastQuestion).toEqual({
      questionId: "local-question",
      updatedAt: "2026-12-25T11:00:00.000Z",
    });
  });
});
