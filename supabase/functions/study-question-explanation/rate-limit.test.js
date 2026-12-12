import { describe, expect, it, vi } from "vitest";
import { consumeStudyQuestionExplanationRateLimit } from "./rate-limit.js";

const USER_ID = "8d2c6a5e-1c72-4f7f-9b3a-6e4f2d1a0c85";

function createService(result) {
  return {
    rpc: vi.fn().mockResolvedValue(result),
  };
}

describe("study question explanation rate limit", () => {
  it("allows a request only when the database explicitly returns true", async () => {
    const service = createService({ data: true, error: null });

    await expect(
      consumeStudyQuestionExplanationRateLimit(service, USER_ID),
    ).resolves.toEqual({ allowed: true, unavailable: false });

    expect(service.rpc).toHaveBeenCalledExactlyOnceWith(
      "consume_study_question_explanation_rate_limit",
      {
        p_user_id: USER_ID,
        p_limit: 8,
        p_window_seconds: 60,
      },
    );
  });

  it("denies a request when the database reports that the limit was reached", async () => {
    const service = createService({ data: false, error: null });

    await expect(
      consumeStudyQuestionExplanationRateLimit(service, USER_ID),
    ).resolves.toEqual({ allowed: false, unavailable: false });
  });

  it("fails closed when the RPC returns an error", async () => {
    const service = createService({
      data: null,
      error: new Error("database unavailable"),
    });

    await expect(
      consumeStudyQuestionExplanationRateLimit(service, USER_ID),
    ).resolves.toEqual({ allowed: false, unavailable: true });
  });

  it("fails closed when the RPC throws", async () => {
    const service = {
      rpc: vi.fn().mockRejectedValue(new Error("connection lost")),
    };

    await expect(
      consumeStudyQuestionExplanationRateLimit(service, USER_ID),
    ).resolves.toEqual({ allowed: false, unavailable: true });
  });

  it("does not treat truthy non-boolean RPC data as permission", async () => {
    const service = createService({ data: "true", error: null });

    await expect(
      consumeStudyQuestionExplanationRateLimit(service, USER_ID),
    ).resolves.toEqual({ allowed: false, unavailable: false });
  });
});
