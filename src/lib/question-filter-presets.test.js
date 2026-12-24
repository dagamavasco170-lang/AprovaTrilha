import { beforeEach, describe, expect, it } from "vitest";
import {
  loadQuestionFilterPresets,
  mergeQuestionFilterPresets,
  normalizeQuestionFilterPresets,
  questionFilterPresetsStorageKey,
} from "./question-filter-presets.js";

describe("filtros salvos do banco de questões", () => {
  beforeEach(() => localStorage.clear());

  it("separa os filtros salvos por usuário e recupera dados locais", () => {
    expect(questionFilterPresetsStorageKey(null)).toBe(
      "er-question-filter-presets:visitor",
    );
    expect(questionFilterPresetsStorageKey("user-1")).toBe(
      "er-question-filter-presets:user-1",
    );
    localStorage.setItem(
      questionFilterPresetsStorageKey("user-1"),
      JSON.stringify([
        {
          id: "preset-1",
          name: "Constitucional · FGV",
          filters: { discipline: "Direito Constitucional", board: "FGV" },
        },
      ]),
    );

    expect(loadQuestionFilterPresets("user-1")).toHaveLength(1);
    expect(loadQuestionFilterPresets("user-2")).toEqual([]);
  });

  it("normaliza nomes, campos e limites sem aceitar registros inválidos", () => {
    const normalized = normalizeQuestionFilterPresets([
      {
        id: "one",
        name: "  Constitucional  ",
        filters: {
          discipline: "Direito Constitucional",
          questionSearch: "x".repeat(150),
        },
      },
      { id: "two", name: "constitucional", filters: { board: "FGV" } },
      { id: "one", name: "Duplicado", filters: {} },
      { id: "", name: "Sem ID", filters: {} },
      ...Array.from({ length: 24 }, (_, index) => ({
        id: "preset-" + index,
        name: "Filtro " + index,
        filters: {},
      })),
    ]);

    expect(normalized).toHaveLength(20);
    expect(normalized[0].id).toBe("preset-4");
    expect(
      normalizeQuestionFilterPresets([
        {
          id: "valid",
          name: "Filtro",
          filters: { discipline: 7, board: "FGV" },
        },
      ])[0].filters,
    ).toMatchObject({ discipline: "", board: "FGV" });
  });

  it("mescla alterações locais e remotas preservando a versão local do mesmo ID", () => {
    const merged = mergeQuestionFilterPresets(
      [
        { id: "shared", name: "Remoto", filters: { board: "FGV" } },
        { id: "remote", name: "Somente remoto", filters: {} },
      ],
      [
        {
          id: "shared",
          name: "Local",
          filters: { discipline: "Direito Constitucional" },
        },
        { id: "local", name: "Somente local", filters: {} },
      ],
    );

    expect(merged.map((preset) => preset.id)).toEqual([
      "shared",
      "remote",
      "local",
    ]);
    expect(merged[0].name).toBe("Local");
  });

  it("recupera armazenamento corrompido sem interromper a área de estudos", () => {
    localStorage.setItem(questionFilterPresetsStorageKey("broken"), "{");
    expect(loadQuestionFilterPresets("broken")).toEqual([]);
  });
});
