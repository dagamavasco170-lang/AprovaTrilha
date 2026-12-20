import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { consumeStudyQuestionExplanationRateLimit } from "../supabase/functions/study-question-explanation/rate-limit.js";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");


test("uses the shared database RPC with the authenticated user and configured window", async () => {
  const calls = [];
  const result = await consumeStudyQuestionExplanationRateLimit(
    {
      async rpc(name, args) {
        calls.push({ name, args });
        return { data: true, error: null };
      },
    },
    "user-123",
  );

  assert.deepEqual(result, { allowed: true, unavailable: false });
  assert.deepEqual(calls, [
    {
      name: "consume_study_question_explanation_rate_limit",
      args: {
        p_user_id: "user-123",
        p_limit: 8,
        p_window_seconds: 60,
      },
    },
  ]);
});

test("returns a rate-limit denial without treating it as an infrastructure error", async () => {
  const result = await consumeStudyQuestionExplanationRateLimit(
    {
      async rpc() {
        return { data: false, error: null };
      },
    },
    "user-123",
  );

  assert.deepEqual(result, { allowed: false, unavailable: false });
});

test("fails closed when the database rate limiter returns an error", async () => {
  const result = await consumeStudyQuestionExplanationRateLimit(
    {
      async rpc() {
        return { data: null, error: new Error("database unavailable") };
      },
    },
    "user-123",
  );

  assert.deepEqual(result, { allowed: false, unavailable: true });
});

test("fails closed when the RPC transport throws", async () => {
  const result = await consumeStudyQuestionExplanationRateLimit(
    {
      async rpc() {
        throw new Error("network unavailable");
      },
    },
    "user-123",
  );

  assert.deepEqual(result, { allowed: false, unavailable: true });
});

test("both explanation endpoints share the persistent per-user rate limit", async () => {
  const [legacyTutor, radarTutor] = await Promise.all([
    readFile(
      resolve(
        repositoryRoot,
        "supabase/functions/study-question-explanation/index.ts",
      ),
      "utf8",
    ),
    readFile(
      resolve(repositoryRoot, "supabase/functions/radar-ai-tutor/index.ts"),
      "utf8",
    ),
  ]);

  assert.ok(
    legacyTutor.includes("consumeStudyQuestionExplanationRateLimit("),
    "legacy explanation endpoint must use the shared database limiter",
  );
  assert.ok(
    radarTutor.includes(
      'from "../study-question-explanation/rate-limit.js"',
    ),
    "Radar AI tutor must import the tested shared limiter",
  );
  assert.ok(
    radarTutor.includes(
      "consumeStudyQuestionExplanationRateLimit(\n    actor.service,\n    actor.userId,\n  )",
    ),
    "Radar AI tutor must charge the authenticated user's shared quota",
  );
  assert.ok(!radarTutor.includes("requestWindows"));
  assert.ok(!radarTutor.includes("takeRateLimit"));
  assert.ok(!radarTutor.includes("MAX_REQUESTS_PER_MINUTE"));

  const authentication = radarTutor.indexOf("actor = await authenticate(req);");
  const rateLimit = radarTutor.indexOf(
    "consumeStudyQuestionExplanationRateLimit(",
  );
  const progressQuery = radarTutor.indexOf('.from("user_data")');
  assert.ok(
    authentication >= 0 && authentication < rateLimit,
    "rate limit must run after authentication",
  );
  assert.ok(
    rateLimit >= 0 && rateLimit < progressQuery,
    "rate limit must run before database work and Gemini generation",
  );

  const unavailableStart = radarTutor.indexOf("if (rateLimit.unavailable)");
  const deniedStart = radarTutor.indexOf("if (!rateLimit.allowed)");
  assert.ok(
    unavailableStart >= 0 &&
      radarTutor.slice(unavailableStart, deniedStart).includes("503,"),
    "database limiter failures must fail closed with HTTP 503",
  );
  assert.ok(
    deniedStart >= 0 &&
      radarTutor.slice(deniedStart).includes("429,") &&
      radarTutor.slice(deniedStart).includes('{ "Retry-After": "60" }'),
    "exhausted quotas must return HTTP 429 with Retry-After",
  );
});
