import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [workflow, buildWorkflow, vercelConfigSource] = await Promise.all([
  readFile(
    new URL("../.github/workflows/vercel-production-release.yml", import.meta.url),
    "utf8",
  ),
  readFile(new URL("../.github/workflows/build.yml", import.meta.url), "utf8"),
  readFile(new URL("../vercel.json", import.meta.url), "utf8"),
]);
const vercelConfig = JSON.parse(vercelConfigSource);

function getJob(source, name) {
  const start = source.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `workflow job "${name}" exists`);
  const remainder = source.slice(start);
  const nextJob = remainder.search(/\n  [a-z0-9_-]+:\n/);
  return nextJob === -1 ? remainder : remainder.slice(0, nextJob);
}

test("Vercel não cria deploy Git automático para main e mantém previews de outras branches", () => {
  assert.equal(vercelConfig.git.deploymentEnabled.main, false);
  assert.notEqual(vercelConfig.git.deploymentEnabled, false);
});

test("a publicação Vercel é acionada somente manualmente e exige confirmação", () => {
  const triggers = workflow.slice(0, workflow.indexOf("\npermissions:"));
  assert.ok(triggers.includes("workflow_dispatch:"));
  assert.ok(triggers.includes("confirm_production:"));
  assert.ok(triggers.includes("default: no"));
  assert.ok(triggers.includes("- no"));
  assert.ok(triggers.includes("- deploy"));
  assert.doesNotMatch(triggers, /^\s+(push|pull_request):/m);
});

test("todos os jobs de publicação exigem main e a escolha explícita deploy", () => {
  for (const jobName of ["checks", "supabase-preflight", "deploy"]) {
    const job = getJob(workflow, jobName);
    assert.ok(job.includes("github.ref == 'refs/heads/main'"));
    assert.ok(job.includes("inputs.confirm_production == 'deploy'"));
  }
  const deploy = getJob(workflow, "deploy");
  assert.match(deploy, /needs:\s*\[checks, supabase-preflight\]/);
  assert.ok(deploy.includes("environment:"));
  assert.ok(deploy.includes("name: vercel-production"));
});

test("o preflight Supabase é somente leitura e bloqueia qualquer estado não sincronizado", () => {
  const preflight = getJob(workflow, "supabase-preflight");
  assert.ok(preflight.includes("supabase migration list --remote="));
  assert.ok(preflight.includes("supabase db push --dry-run"));
  assert.ok(preflight.includes("Would push these migrations:"));
  assert.ok(preflight.includes("Remote database is up to date."));
  assert.ok(!preflight.includes("supabase db push --yes"));
  assert.ok(!preflight.includes("supabase migration repair"));
});

test("o deploy staged é testado antes de promover os domínios de produção", () => {
  const deploy = getJob(workflow, "deploy");
  const stageIndex = deploy.indexOf("vercel deploy --prebuilt --prod --skip-domain");
  const versionTestIndex = deploy.indexOf("npx playwright test e2e/version.spec.js");
  const freshnessIndex = deploy.indexOf("Confirmar que main não avançou durante a publicação");
  const promoteIndex = deploy.indexOf('vercel promote "$DEPLOYMENT_URL"');
  assert.ok(stageIndex >= 0);
  assert.ok(versionTestIndex > stageIndex);
  assert.ok(freshnessIndex > versionTestIndex);
  assert.ok(promoteIndex > freshnessIndex);
  assert.ok(deploy.includes("env GITHUB_ACTIONS=false vercel build --prod"));
});

test("a publicação usa credencial Vercel de ambiente, não credenciais no código", () => {
  const deploy = getJob(workflow, "deploy");
  assert.ok(deploy.includes("secrets.VERCEL_TOKEN"));
  assert.ok(deploy.includes("vars.VERCEL_ORG_ID"));
  assert.ok(deploy.includes("vars.VERCEL_PROJECT_ID"));
  assert.ok(deploy.includes("Configure VERCEL_TOKEN"));
  assert.ok(deploy.includes("timeout-minutes: 30"));
});

test("o CI normal não aguarda mais um deploy Git automático da Vercel", () => {
  assert.ok(!buildWorkflow.includes("vercel-production-test:"));
  assert.ok(!buildWorkflow.includes("vercel-production-gate:"));
});
