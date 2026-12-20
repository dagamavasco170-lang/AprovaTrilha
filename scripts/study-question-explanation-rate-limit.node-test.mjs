import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

import { consumeStudyQuestionExplanationRateLimit } from "../supabase/functions/study-question-explanation/rate-limit.js";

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

  assert.match(
    legacyTutor,
    /consumeStudyQuestionExplanationRateLimit\\(\\s*service,\\s*userId\\s*\\)/,
  );
  assert.match(
    radarTutor,
    /from "\\.\\.\\/study-question-explanation\\/rate-limit\\.js"/,
  );
  assert.match(
    radarTutor,
    /consumeStudyQuestionExplanationRateLimit\\(\\s*actor\\.service,\\s*actor\\.userId\\s*\\)/,
  );
  assert.doesNotMatch(
    radarTutor,
    /requestWindows|takeRateLimit|MAX_REQUESTS_PER_MINUTE/,
  );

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
  assert.match(radarTutor, /if \\(rateLimit\\.unavailable\\)[\\s\\S]{0,800}503/);
  assert.match(radarTutor, /if \\(!rateLimit\\.allowed\\)[\\s\\S]{0,800}429/);
});
