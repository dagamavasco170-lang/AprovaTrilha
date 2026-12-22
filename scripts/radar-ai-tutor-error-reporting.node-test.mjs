import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const { summarizeTutorError } = await import(
  "../supabase/functions/radar-ai-tutor/error-diagnostics.js",
);

const tutorSource = await readFile(
  new URL("../supabase/functions/radar-ai-tutor/index.ts", import.meta.url),
  "utf8",
);

test("preserves error metadata", () => {
  const error = new TypeError("Cannot read property from null");

  assert.deepEqual(summarizeTutorError(error), {
    name: "TypeError",
    message: "Cannot read property from null",
  });
});

test("redacts secrets and personal identifiers", () => {
  const secret = [
    "Bearer abc.def.ghi apikey=secret-value",
    "AIza123456789012345678901234567890",
    "sb_secret_abcdefghijklmnop",
    "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
    "user=123e4567-e89b-42d3-a456-426614174000",
  ].join(" ");
  const summary = summarizeTutorError(new Error(secret));

  assert.equal(summary.name, "Error");
  assert.doesNotMatch(
    summary.message,
    /abc\.def\.ghi|secret-value|AIza123|sb_secret_|eyJhbGci|123e4567/,
  );
  assert.match(summary.message, /Bearer \[redacted\]/);
  assert.match(summary.message, /\[redacted-google-key\]/);
  assert.match(summary.message, /\[redacted-supabase-key\]/);
  assert.match(summary.message, /\[redacted-jwt\]/);
  assert.match(summary.message, /\[redacted-id\]/);
});

test("handles unknown errors and bounded messages", () => {
  assert.deepEqual(summarizeTutorError("unexpected failure"), {
    name: "UnknownError",
    message: "unexpected failure",
  });
  assert.equal(
    summarizeTutorError(new Error("x".repeat(900))).message.length,
    500,
  );
});

test("logs redacted diagnostics and returns a correlation ID", () => {
  assert.match(tutorSource, /summarizeTutorError\(error\)/);
  assert.match(
    tutorSource,
    /console\.error\("radar-ai-tutor request failed:"/,
  );
  assert.match(tutorSource, /const diagnosticId = crypto\.randomUUID\(\)/);
  assert.ok(
    tutorSource.includes(
      'error: "Falha interna ao preparar a resposta fundamentada."',
    ),
  );
  assert.match(tutorSource, /diagnosticId,/);
});
