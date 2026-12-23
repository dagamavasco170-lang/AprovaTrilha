const TEST_ENVIRONMENT = {
  SUPABASE_URL: "https://editalradar-test.supabase.co",
  SUPABASE_ANON_KEY: "test-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  GEMINI_API_KEY: "test-gemini-key",
};

for (const [key, value] of Object.entries(TEST_ENVIRONMENT)) {
  Deno.env.set(key, value);
}

const { handleTutorRequest } = await import("../radar-ai-tutor/index.ts");
const { handleStudyQuestionExplanation } = await import(
  "../study-question-explanation/index.ts"
);
const { handleClaimReviewRequest } = await import(
  "../radar-ai-claim-review/index.ts"
);

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function assertEquals(actual: unknown, expected: unknown, message: string) {
  if (actual !== expected) {
    throw new Error(
      `${message}: expected ${String(expected)}, received ${String(actual)}`,
    );
  }
}

function createOversizedStreamRequest(maxBytes: number) {
  let cancelled = false;
  const payload = new TextEncoder().encode(
    JSON.stringify({ payload: "x".repeat(maxBytes) }),
  );
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(payload);
    },
    cancel() {
      cancelled = true;
    },
  });
  const init = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body,
    duplex: "half",
  } as RequestInit;

  return {
    request: new Request(
      "https://edge.test/functions/v1/request-body-test",
      init,
    ),
    wasCancelled: () => cancelled,
  };
}

async function assertRejectedBeforeExternalCalls(
  handler: (request: Request) => Promise<Response>,
  maxBytes: number,
  endpoint: string,
) {
  const streamed = createOversizedStreamRequest(maxBytes);
  const originalFetch = globalThis.fetch;
  let fetchCalls = 0;
  globalThis.fetch = async () => {
    fetchCalls += 1;
    throw new Error(
      "Oversized request must be rejected before network access.",
    );
  };

  try {
    const response = await handler(streamed.request);
    const payload = await response.json();

    assertEquals(response.status, 413, endpoint + " HTTP status");
    assertEquals(
      payload.error,
      "Solicitação excede o limite permitido.",
      endpoint + " public error",
    );
    assertEquals(
      fetchCalls,
      0,
      endpoint + " must not authenticate or query",
    );
    assert(
      streamed.wasCancelled(),
      endpoint + " must cancel the oversized request stream",
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

Deno.test(
  "radar-ai-tutor rejects oversized streamed bodies before authentication",
  async () => {
    await assertRejectedBeforeExternalCalls(
      handleTutorRequest,
      16000,
      "radar-ai-tutor",
    );
  },
);

Deno.test(
  "study-question-explanation rejects oversized streamed bodies before authentication",
  async () => {
    await assertRejectedBeforeExternalCalls(
      handleStudyQuestionExplanation,
      5000,
      "study-question-explanation",
    );
  },
);

Deno.test(
  "radar-ai-claim-review rejects oversized streamed bodies before admin checks",
  async () => {
    await assertRejectedBeforeExternalCalls(
      handleClaimReviewRequest,
      12000,
      "radar-ai-claim-review",
    );
  },
);
