import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(
  new URL("../.github/workflows/build.yml", import.meta.url),
  "utf8",
);
const webChangeDetection =
  workflow.match(
    /      - name: Detect web app changes[\\s\\S]*?(?=\\n      - name: )/,
  )?.[0] || "";
const deployJob = workflow.slice(workflow.indexOf("\\n  deploy:\\n"));

test("alterações no app e no mecanismo do Pages exigem novo artefato web", () => {
  assert.notEqual(webChangeDetection, "");
  assert.match(webChangeDetection, /src\\//);
  assert.match(webChangeDetection, /public\\//);
  assert.match(webChangeDetection, /scripts\\/github-pages-path\\.mjs/);
  assert.match(webChangeDetection, /\\.github\\/workflows\\/build\\.yml/);
});

test("push na main publica o site após build e preflight de migrations limpo", () => {
  assert.notEqual(deployJob, workflow);
  assert.match(deployJob, /github\\.ref == 'refs\\/heads\\/main'/);
  assert.match(deployJob, /needs\\.build\\.result == 'success'/);
  assert.match(
    deployJob,
    /needs\\.supabase-migrations-preflight\\.result == 'success'/,
  );
  assert.match(
    deployJob,
    /needs\\.build\\.outputs\\.web_deploy_required == 'true'/,
  );
  assert.match(
    deployJob,
    /github\\.event_name == 'push' &&\\s*needs\\.supabase-migrations-preflight\\.outputs\\.pending == 'false'/,
  );
});

test("publicações manuais mantêm os gates explícitos e separados", () => {
  assert.match(deployJob, /github\\.event_name == 'workflow_dispatch'/);
  assert.match(deployJob, /inputs\\.publish_site/);
  assert.match(deployJob, /inputs\\.release_production/);
  assert.match(deployJob, /needs\\.supabase-migrations\\.result == 'success'/);
  assert.match(deployJob, /needs\\.supabase-migrations-preflight\\.outputs\\.pending == 'false'/);
});
