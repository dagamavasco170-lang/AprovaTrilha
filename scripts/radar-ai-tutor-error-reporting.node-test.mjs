import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  summarizeTutorError,
} from "../supabase/functions/radar-ai-tutor/error-diagnostics.js";

const tutorSource = await readFile(
  new URL("../supabase/functions/radar-ai-tutor/index.ts", import.meta.url),
  "utf8",
);

test("summarizeTutorError preserves useful error metadata", () => {
  assert.deepEqual(
    summarizeTutorError(new TypeError("Cannot read property from null")),
    {
      name: "TypeError",
      message: "Cannot read property from null",
    },
  );
});

test("summarizeTutorError redacts credentials and personal identifiers", () => {
  const summary = summarizeTutorError(
    new Error(
      "Bearer abc.def.ghi apikey=secret-value " +
        "AIza123456789012345678901234567890 " +
        "sb_secret_abcdefghijklmnop " +
        "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature " +
        "user=123e4567-e89b-42d3-a456-426614174000",
    ),
  );

  assert.equal(summary.name, "Error");
  assert.doesNotMatch(
    summary.message,
    /abc\\.def\\.ghi|secret-value|AIza123|sb_secret_|eyJhbGci|123e4567/,
  );
  assert.match(summary.message, /Bearer \\[redacted\\]/);
  assert.match(summary.message, /\\[redacted-google-key\\]/);
  assert.match(summary.message, /\\[redacted-supabase-key\\]/);
  assert.match(summary.message, /\\[redacted-jwt\\]/);
  assert.match(summary.message, /\\[redacted-id\\]/);
});

test(
  "summarizeTutorError handles non-Error values and bounds message length",
  () => {
    assert.deepEqual(summarizeTutorError("unexpected failure"), {
      name: "UnknownError",
      message: "unexpected failure",
    });
    assert.equal(
      summarizeTutorError(new Error("x".repeat(900))).message.length,
      500,
    );
  },
);

test(
  "tutor logs sanitized error details without exposing them to the client",
  () => {
    assert.match(tutorSource, /summarizeTutorError\\(error\\)/);
    assert.match(
      tutorSource,
      /console\\.error\\("radar-ai-tutor request failed:"/,
    );
    assert.match(tutorSource, /const diagnosticId = crypto\\.randomUUID\\(\\)/);
    assert.match(
      tutorSource,
      /error: "Falha interna ao preparar a resposta fundamentada\\."/,
    );
    assert.match(tutorSource, /diagnosticId,/);
  },
);
