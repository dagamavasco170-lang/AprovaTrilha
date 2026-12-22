import { readFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { summarizeTutorError } from "./error-diagnostics.js";

const tutorSource = await readFile(
  new URL("./index.ts", import.meta.url),
  "utf8",
);

describe("tutor error diagnostics", () => {
  it("preserves useful error metadata", () => {
    expect(
      summarizeTutorError(
        new TypeError("Cannot read property from null"),
      ),
    ).toEqual({
      name: "TypeError",
      message: "Cannot read property from null",
    });
  });

  it("redacts credentials and personal identifiers", () => {
    const secret = [
      "Bearer abc.def.ghi apikey=secret-value",
      "AIza123456789012345678901234567890",
      "sb_secret_abcdefghijklmnop",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
      "user=123e4567-e89b-42d3-a456-426614174000",
    ].join(" ");
    const summary = summarizeTutorError(new Error(secret));

    expect(summary.name).toBe("Error");
    expect(summary.message).not.toContain("abc.def.ghi");
    expect(summary.message).not.toContain("secret-value");
    expect(summary.message).not.toContain("AIza123");
    expect(summary.message).not.toContain("sb_secret_");
    expect(summary.message).not.toContain("eyJhbGci");
    expect(summary.message).not.toContain("123e4567");
    expect(summary.message).toContain("Bearer [redacted]");
    expect(summary.message).toContain("[redacted-google-key]");
    expect(summary.message).toContain("[redacted-supabase-key]");
    expect(summary.message).toContain("[redacted-jwt]");
    expect(summary.message).toContain("[redacted-id]");
  });

  it("handles unknown errors and bounds message length", () => {
    expect(summarizeTutorError("unexpected failure")).toEqual({
      name: "UnknownError",
      message: "unexpected failure",
    });
    expect(
      summarizeTutorError(new Error("x".repeat(900))).message,
    ).toHaveLength(500);
  });

  it("logs sanitized details and returns only a correlation ID", () => {
    expect(tutorSource).toContain("summarizeTutorError(error)");
    expect(tutorSource).toContain(
      'console.error("radar-ai-tutor request failed:"',
    );
    expect(tutorSource).toContain(
      "const diagnosticId = crypto.randomUUID()",
    );
    expect(tutorSource).toContain(
      'error: "Falha interna ao preparar a resposta fundamentada."',
    );
    expect(tutorSource).toContain("diagnosticId,");
  });
});
