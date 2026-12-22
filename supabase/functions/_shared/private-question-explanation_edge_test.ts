import {
  loadPrivateQuestionExplanation,
  loadPrivateQuestionExplanations,
} from "./private-question-explanation.ts";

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

function fakeService(reply: Record<string, unknown>) {
  const calls: Array<Record<string, unknown>> = [];
  return {
    calls,
    service: {
      from(table: string) {
        return {
          select(columns: string) {
            return {
              eq(column: string, value: number) {
                return {
                  maybeSingle: async () => {
                    calls.push({ table, columns, column, value });
                    return reply;
                  },
                };
              },
              in(column: string, values: number[]) {
                calls.push({ table, columns, column, values });
                return Promise.resolve(reply);
              },
            };
          },
        };
      },
    },
  };
}

Deno.test("loads a private explanation for a single question", async () => {
  const { service, calls } = fakeService({
    data: { explanation: "Texto reservado aos leitores internos." },
    error: null,
  });
  const result = await loadPrivateQuestionExplanation(service, 42);

  assertEquals(
    result,
    "Texto reservado aos leitores internos.",
    "private explanation",
  );
  assertEquals(calls.length, 1, "query count");
  assertEquals(calls[0].table, "study_question_explanations", "table");
  assertEquals(calls[0].column, "question_id", "filter");
  assertEquals(calls[0].value, 42, "question id");
});

Deno.test(
  "keeps legacy behavior before the private table exists",
  async () => {
    const { service } = fakeService({
      data: null,
      error: { code: "PGRST205", message: "missing table" },
    });
    const result = await loadPrivateQuestionExplanation(service, 42);

    assertEquals(result, null, "legacy fallback");
  },
);

Deno.test("loads a map of private explanations in one batch", async () => {
  const { service, calls } = fakeService({
    data: [
      { question_id: 42, explanation: "Explicação A." },
      { question_id: 43, explanation: "Explicação B." },
    ],
    error: null,
  });
  const result = await loadPrivateQuestionExplanations(
    service,
    [42, 43, 42, 0, -1],
  );

  assertEquals(result.size, 2, "map size");
  assertEquals(result.get(42), "Explicação A.", "first explanation");
  assertEquals(result.get(43), "Explicação B.", "second explanation");
  assertEquals(calls.length, 1, "batch query count");
  assertEquals(calls[0].column, "question_id", "batch filter");
  assertEquals(
    (calls[0].values as number[]).length,
    2,
    "deduplicated valid ids",
  );
});

Deno.test("does not hide errors unrelated to a missing table", async () => {
  const failure = { code: "42501", message: "permission denied" };
  const { service } = fakeService({ data: null, error: failure });
  let thrown: unknown;
  try {
    await loadPrivateQuestionExplanation(service, 42);
  } catch (error) {
    thrown = error;
  }

  assert(thrown === failure, "permission errors must be propagated");
});

Deno.test(
  "does not query when no valid question ids are supplied",
  async () => {
    const { service, calls } = fakeService({ data: [], error: null });
    const result = await loadPrivateQuestionExplanations(service, [0, -1]);

    assertEquals(result.size, 0, "empty result");
    assertEquals(calls.length, 0, "query count");
  },
);
