import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(
  new URL("../.github/workflows/build.yml", import.meta.url),
  "utf8",
);
const webChangeDetection =
  workflow.match(
    /      - name: Detect web app changes[\s\S]*?(?=\n      - name: )/,
  )?.[0] || "";
const deployJobStart = workflow.indexOf("\n  deploy:\n");
const deployJob =
  deployJobStart < 0 ? "" : workflow.slice(deployJobStart);
const normalizedDeployJob = deployJob.replace(/\s+/g, " ");
const pushPublishGate = [
  "github.event_name == 'push' &&",
  "needs.supabase-migrations-preflight.outputs.pending == 'false'",
].join(" ");

test("detecta mudanças no app e no workflow do Pages", () => {
  assert.notEqual(webChangeDetection, "");
  assert.ok(webChangeDetection.includes("src/"));
  assert.ok(webChangeDetection.includes("public/"));
  assert.ok(
    webChangeDetection.includes("|scripts/github-pages-path\\.mjs$"),
  );
  assert.ok(
    webChangeDetection.includes("|\\.github/workflows/build\\.yml$"),
  );
});

test("publica push da main após build e preflight limpo", () => {
  assert.notEqual(deployJob, "");
  assert.match(deployJob, /github\.ref == 'refs\/heads\/main'/);
  assert.match(deployJob, /needs\.build\.result == 'success'/);
  assert.match(
    deployJob,
    /needs\.supabase-migrations-preflight\.result == 'success'/,
  );
  assert.match(
    deployJob,
    /needs\.build\.outputs\.web_deploy_required == 'true'/,
  );
  assert.ok(normalizedDeployJob.includes(pushPublishGate));
});

test("preserva os gates manuais de publicação e migrations", () => {
  assert.match(deployJob, /github\.event_name == 'workflow_dispatch'/);
  assert.match(deployJob, /inputs\.publish_site/);
  assert.match(deployJob, /inputs\.release_production/);
  assert.match(
    deployJob,
    /needs\.supabase-migrations\.result == 'success'/,
  );
  assert.match(
    deployJob,
    /needs\.supabase-migrations-preflight\.outputs\.pending == 'false'/,
  );
});
