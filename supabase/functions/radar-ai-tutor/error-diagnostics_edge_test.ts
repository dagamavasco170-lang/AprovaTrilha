const TEST_ENVIRONMENT = {
  SUPABASE_URL: "https://editalradar-test.supabase.co",
  SUPABASE_ANON_KEY: "test-publishable-key",
  SUPABASE_SERVICE_ROLE_KEY: "test-service-role-key",
  GEMINI_API_KEY: "test-gemini-key",
};
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

for (const [key, value] of Object.entries(TEST_ENVIRONMENT)) {
  Deno.env.set(key, value);
}

const { handleTutorRequest } = await import("./index.ts");

const PRIVATE_MARKER = "private-student-content-must-not-be-logged";
const TEST_USER_TOKEN = "test-user-jwt";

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

function assertUuid(value: unknown, message: string) {
  assert(typeof value === "string" && UUID_PATTERN.test(value), message);
}

function createTutorRequest() {
  return new Request("https://edge.test/functions/v1/radar-ai-tutor", {
    method: "POST",
    headers: {
      Authorization: "Bearer " + TEST_USER_TOKEN,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      questionId: 1001,
      message: "Explique a justificativa cadastrada.",
    }),
  });
}

async function invokeWithMocks(fetchMock: typeof fetch) {
  const originalFetch = globalThis.fetch;
  const originalConsoleError = console.error;
  const logs: unknown[][] = [];

  globalThis.fetch = fetchMock;
  console.error = (...args: unknown[]) => {
    logs.push(args);
  };

  try {
    const response = await handleTutorRequest(createTutorRequest());
    return {
      status: response.status,
      body: (await response.json()) as Record<string, unknown>,
      logs,
    };
  } finally {
    globalThis.fetch = originalFetch;
    console.error = originalConsoleError;
  }
}

Deno.test(
  "responde 401 e correlaciona a falha real de autenticação",
  async () => {
    const result = await invokeWithMocks((input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.pathname === "/auth/v1/user") {
        return Promise.resolve(
          Response.json(
            {
              code: "bad_jwt",
              message: PRIVATE_MARKER,
            },
            { status: 401 },
          ),
        );
      }
      return Promise.resolve(
        new Response("Unexpected request", { status: 404 }),
      );
    });

    assertEquals(result.status, 401, "HTTP status");
    assertEquals(
      result.body.error,
      "Não foi possível autenticar a solicitação.",
      "mensagem pública",
    );
    assertUuid(result.body.diagnosticId, "ID de correlação na resposta");

    const event = result.logs.find(
      (entry) => entry[0] === "Authentication failed in radar-ai-tutor:",
    );
    assert(event, "o handler deve registrar o evento de autenticação");
    const diagnostic = event[1] as Record<string, unknown>;
    assertEquals(
      diagnostic.diagnosticId,
      result.body.diagnosticId,
      "o log e a resposta devem compartilhar o ID de correlação",
    );
    assertEquals(diagnostic.name, "Error", "classe de erro sanitizada");
    assert(!("status" in diagnostic), "não deve inventar status da exceção");
    assert(
      !("message" in diagnostic),
      "mensagem de exceção não deve ser registrada",
    );
    assert(
      !("stack" in diagnostic),
      "stack de exceção não deve ser registrada",
    );
    assert(
      !JSON.stringify(result.logs).includes(PRIVATE_MARKER),
      "conteúdo privado da exceção não pode chegar aos logs",
    );
  },
);

Deno.test(
  "usa o JWT do estudante em user_data e mantém diagnóstico para falha PostgREST posterior",
  async () => {
    let userDataAuthorization = "";
    let userDataApiKey = "";
    const result = await invokeWithMocks((input, init) => {
      const request = input instanceof Request
        ? input
        : new Request(input, init);
      const url = new URL(request.url);

      if (url.pathname === "/auth/v1/user") {
        return Promise.resolve(
          Response.json({
            id: "11111111-1111-4111-8111-111111111111",
            aud: "authenticated",
            role: "authenticated",
            email: "student@example.test",
            app_metadata: {},
            user_metadata: {},
            created_at: "2026-01-01T00:00:00.000Z",
          }),
        );
      }

      if (
        url.pathname ===
        "/rest/v1/rpc/consume_study_question_explanation_rate_limit"
      ) {
        return Promise.resolve(Response.json(true));
      }

      if (url.pathname === "/rest/v1/user_data") {
        userDataAuthorization = request.headers.get("authorization") || "";
        userDataApiKey = request.headers.get("apikey") || "";
        return Promise.resolve(
          Response.json({
            question_progress: {
              attempts: [{ questionId: 1001, correct: true }],
            },
          }),
        );
      }

      if (url.pathname === "/rest/v1/study_questions") {
        return Promise.resolve(
          Response.json(
            {
              code: "XX000",
              message: PRIVATE_MARKER,
              details: "private details",
              hint: "private hint",
            },
            { status: 500 },
          ),
        );
      }

      return Promise.resolve(
        new Response("Unexpected request", { status: 404 }),
      );
    });

    assertEquals(result.status, 500, "HTTP status");
    assertEquals(
      userDataAuthorization,
      "Bearer " + TEST_USER_TOKEN,
      "user_data deve ser lida com o JWT do próprio estudante",
    );
    assertEquals(
      userDataApiKey,
      TEST_ENVIRONMENT.SUPABASE_ANON_KEY,
      "user_data deve usar a chave pública, não service_role",
    );
    assertEquals(
      result.body.error,
      "Falha interna ao preparar a resposta fundamentada.",
      "mensagem pública",
    );
    assertUuid(result.body.diagnosticId, "ID de correlação na resposta");

    const event = result.logs.find(
      (entry) => entry[0] === "radar-ai-tutor request failed:",
    );
    assert(event, "o handler deve registrar a falha interna");
    const diagnostic = event[1] as Record<string, unknown>;
    assertEquals(
      diagnostic.diagnosticId,
      result.body.diagnosticId,
      "o log e a resposta devem compartilhar o ID de correlação",
    );
    assertEquals(diagnostic.name, "UnknownError", "classe de erro segura");
    assertEquals(diagnostic.code, "XX000", "código SQLSTATE");
    assert(!("status" in diagnostic), "não deve inventar status da exceção");
    assert(
      !("message" in diagnostic),
      "mensagem de exceção não deve ser registrada",
    );
    assert(
      !("stack" in diagnostic),
      "stack de exceção não deve ser registrada",
    );
    assert(
      !JSON.stringify(result.logs).includes(PRIVATE_MARKER),
      "conteúdo privado da exceção não pode chegar aos logs",
    );
  },
);
