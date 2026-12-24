import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const workflow = await readFile(
  new URL("../.github/workflows/actions-cleanup.yml", import.meta.url),
  "utf8",
);

test("artifact cleanup respects the effective GitHub expiration date", () => {
  assert.match(
    workflow,
    /const expiresAt = Date\.parse\(artifact\.expires_at \|\| ""\)/,
  );
  assert.match(
    workflow,
    /if \(!Number\.isFinite\(expiresAt\) \|\| expiresAt > Date\.now\(\)\) continue;/,
  );
  assert.doesNotMatch(
    workflow,
    /new Date\(artifact\.created_at\)\.getTime\(\) >= cutoff/,
  );
});
