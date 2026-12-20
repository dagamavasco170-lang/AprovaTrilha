import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import StudyQuestionAdmin from "./StudyQuestionAdmin.jsx";

vi.mock("./OfficialExamImportAdmin.jsx", () => ({ default: () => null }));
vi.mock("./QuestionIssueReportsAdmin.jsx", () => ({ default: () => null }));
vi.mock("./RadarAiClaimReviewAdmin.jsx", () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const createQuestion = (overrides = {}) => ({
  id: 42,
  discipline: "Direito Administrativo",
  topic: "Atos administrativos",
  difficulty: "Intermediária",
  prompt: "Enunciado de uma questão gerada por IA.",
  origin: "ai_generated",
  published: false,
  review_status: "manual_review",
  review_score: 89,
  created_at: "2026-12-20T12:00:00.000Z",
  ...overrides,
});

function createAuthClient(question = createQuestion()) {
  const questions = [question];
  const updates = [];

  const matchesFilters = (row, filters) =>
    filters.every(([column, value]) => row[column] === value);

  const from = vi.fn((table) => {
    const filters = [];
    let updatePayload = null;
    const builder = {
      select: vi.fn(() => builder),
      eq: vi.fn((column, value) => {
        filters.push([column, value]);
        return builder;
      }),
      order: vi.fn(() => builder),
      limit: vi.fn(async () => ({
        data:
          table === "study_questions"
            ? questions.filter((row) => matchesFilters(row, filters))
            : [],
        error: null,
      })),
      in: vi.fn(async () => ({ data: [], error: null })),
      update: vi.fn((payload) => {
        updatePayload = payload;
        return builder;
      }),
      then(resolve, reject) {
        if (updatePayload) {
          const matching = questions.filter((row) =>
            matchesFilters(row, filters),
          );
          updates.push({
            table,
            payload: updatePayload,
            filters: [...filters],
          });
          for (const row of matching) Object.assign(row, updatePayload);
          return Promise.resolve({ data: null, error: null }).then(
            resolve,
            reject,
          );
        }

        const data =
          table === "study_questions"
            ? questions.filter((row) => matchesFilters(row, filters))
            : [];
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return builder;
  });

  return {
    authClient: { from },
    updates,
  };
}

describe("StudyQuestionAdmin AI draft moderation", () => {
  it("explains the publication restriction and never offers an approval action", async () => {
    const { authClient } = createAuthClient();
    render(<StudyQuestionAdmin authClient={authClient} userId="admin-1" />);

    expect(
      await screen.findByText(
        "Publicação de questões geradas por IA bloqueada",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText("Enunciado de uma questão gerada por IA."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Aprovar e publicar" }),
    ).toBeNull();
    expect(
      screen.getByRole("button", { name: "Reprovar rascunho" }),
    ).toBeTruthy();
  });

  it("rejects a draft without ever setting published to true", async () => {
    const { authClient, updates } = createAuthClient();
    render(<StudyQuestionAdmin authClient={authClient} userId="admin-1" />);

    fireEvent.click(
      await screen.findByRole("button", { name: "Reprovar rascunho" }),
    );

    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toMatchObject({
      table: "study_questions",
      payload: {
        published: false,
        review_status: "rejected",
      },
      filters: [
        ["id", 42],
        ["origin", "ai_generated"],
        ["published", false],
        ["review_status", "manual_review"],
      ],
    });
    expect(updates[0].payload).not.toHaveProperty("published", true);
    expect(
      await screen.findByText(
        "Rascunho rejeitado e mantido fora do banco público.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Aprovar e publicar" }),
    ).toBeNull();
  });

  it("does not expose moderation actions for an already approved private draft", async () => {
    const { authClient } = createAuthClient({
      ...createQuestion(),
      review_status: "admin_approved",
    });
    render(<StudyQuestionAdmin authClient={authClient} userId="admin-1" />);

    expect(
      await screen.findByText(
        "Publicação de questões geradas por IA bloqueada",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Aprovar e publicar" }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Reprovar rascunho" }),
    ).toBeNull();
  });
});
