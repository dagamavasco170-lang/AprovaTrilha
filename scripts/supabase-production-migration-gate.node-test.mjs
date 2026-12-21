import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const workflow = await readFile(
  new URL("../.github/workflows/build.yml", import.meta.url),
  "utf8",
);

function getJob(name) {
  const start = workflow.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `workflow job "${name}" exists`);
  const remainder = workflow.slice(start);
  const nextJob = remainder.search(/\n  [a-z0-9_-]+:\n/);
  return nextJob === -1 ? remainder : remainder.slice(0, nextJob);
}

test("migrations de produção exigem execução manual e opção explicitamente habilitada", () => {
  const input = workflow.slice(
    workflow.indexOf("  workflow_dispatch:"),
    workflow.indexOf("\n\npermissions:"),
  );
  const migrationJob = getJob("supabase-migrations");

  assert.match(input, /release_production:[\s\S]*?default: false/);
  assert.match(migrationJob, /github\.event_name == 'workflow_dispatch'/);
  assert.match(migrationJob, /inputs\.release_production/);
  assert.doesNotMatch(migrationJob, /github\.event_name == 'push'/);
  assert.match(migrationJob, /supabase db push --yes/);
});

test("push na main mantém pré-validação Supabase estritamente somente leitura", () => {
  const preflight = getJob("supabase-migrations-preflight");

  assert.match(preflight, /github\.event_name == 'push'/);
  assert.match(preflight, /supabase db push --dry-run/);
  assert.doesNotMatch(preflight, /supabase db push --yes/);
});

test("publicação do GitHub Pages não depende da execução de migrations", () => {
  const deploy = getJob("deploy");

  assert.match(deploy, /github\.event_name == 'push'/);
  assert.match(deploy, /needs: \[build\]/);
  assert.doesNotMatch(deploy, /needs: \[build, supabase-migrations\]/);
});

test("publicação das Edge Functions continua condicionada às migrations manuais", () => {
  const functions = getJob("supabase-functions");

  assert.match(functions, /github\.event_name == 'workflow_dispatch'/);
  assert.match(functions, /inputs\.release_production/);
  assert.match(functions, /needs: \[build, supabase-migrations\]/);
});
