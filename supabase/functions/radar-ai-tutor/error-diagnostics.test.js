import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { summarizeTutorError } from "./error-diagnostics.js";

const tutorSource = await readFile(
  "supabase/functions/radar-ai-tutor/index.ts",
  "utf8",
);

describe("tutor error diagnostics", () => {
  it("preserves allowlisted error metadata", () => {
    const error = new TypeError("database rejected a sensitive request");
    Object.assign(error, { code: "23505", status: 503 });

    expect(summarizeTutorError(error)).toEqual({
      name: "TypeError",
      code: "23505",
      status: 503,
    });
  });

  it("preserves allowlisted network and PostgREST codes", () => {
    const networkError = new Error("connection failed");
    Object.assign(networkError, { code: "ECONNRESET", statusCode: 429 });
    const postgrestError = new Error("request failed");
    Object.assign(postgrestError, { code: "PGRST116" });

    expect(summarizeTutorError(networkError)).toEqual({
      name: "Error",
      code: "ECONNRESET",
      status: 429,
    });
    expect(summarizeTutorError(postgrestError)).toEqual({
      name: "Error",
      code: "PGRST116",
    });
  });

  it("never emits arbitrary exception messages or stacks", () => {
    const error = new Error(
      "student@example.com CPF 123.456.789-00 " +
        "question text: held without sleep under police custody",
    );
    error.stack = "student@example.com 123.456.789-00";

    expect(summarizeTutorError(error)).toEqual({ name: "Error" });
  });

  it("rejects untrusted names, codes and invalid status values", () => {
    const error = new Error("user-provided message");
    Object.assign(error, {
      name: "StudentName123",
      code: "student@example.com",
      status: 700,
      statusCode: 200,
    });

    expect(summarizeTutorError(error)).toEqual({
      name: "UnknownError",
    });
    expect(summarizeTutorError("unexpected failure")).toEqual({
      name: "UnknownError",
    });
  });

  it("keeps correlation IDs and generic client responses", () => {
    expect(tutorSource.split("summarizeTutorError(error)")).toHaveLength(3);
    expect(
      tutorSource.split("const diagnosticId = crypto.randomUUID()"),
    ).toHaveLength(3);
    expect(tutorSource).toContain(
      'console.error("Authentication failed in radar-ai-tutor:", {',
    );
    expect(tutorSource).toContain(
      'console.error("radar-ai-tutor request failed:"',
    );
    expect(tutorSource).toContain(
      'error: "Falha interna ao preparar a resposta fundamentada."',
    );
    expect(tutorSource).toContain("diagnosticId,");
  });
});
