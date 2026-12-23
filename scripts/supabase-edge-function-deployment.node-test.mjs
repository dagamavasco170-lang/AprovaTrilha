import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";

const workflow = await readFile(
  new URL("../.github/workflows/build.yml", import.meta.url),
  "utf8",
);

function getJob(source, name) {
  const start = source.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `workflow job "${name}" exists`);
  const remainder = source.slice(start);
  const nextJob = remainder.search(/\n  [a-z0-9_-]+:\n/);
  return nextJob === -1 ? remainder : remainder.slice(0, nextJob);
}

const functionsJob = getJob(workflow, "supabase-functions");
const deployCommands = [
  ...functionsJob.matchAll(
    /^\s+run: supabase functions deploy ([a-z0-9-]+)(.*)$/gm,
  ),
].map((match) => ({ name: match[1], args: match[2] }));

test("o deploy manual inclui toda Edge Function versionada no repositório", async () => {
  const directories = await readdir(
    new URL("../supabase/functions/", import.meta.url),
    { withFileTypes: true },
  );
  const trackedFunctions = directories
    .filter((entry) => entry.isDirectory() && entry.name !== "_shared")
    .map((entry) => entry.name)
    .sort();
  const deployedFunctions = deployCommands
    .map((command) => command.name)
    .sort();

  assert.deepEqual(
    deployedFunctions,
    trackedFunctions,
    "cada Edge Function deve ser publicada exatamente uma vez",
  );
  assert.equal(
    new Set(deployedFunctions).size,
    deployedFunctions.length,
    "o workflow não deve publicar a mesma função duas vezes",
  );
});

test("o deploy preserva verify_jwt=false somente nas funções com autenticação interna", () => {
  const withoutGatewayJwt = deployCommands
    .filter(({ args }) => args.includes("--no-verify-jwt"))
    .map(({ name }) => name)
    .sort();

  assert.deepEqual(withoutGatewayJwt, [
    "diagnostics-ingest",
    "push-queue-worker",
    "question-factory",
  ]);
});

test("as seis funções com JWT obrigatório recebem probes sem sessão", () => {
  const probe = functionsJob.match(/for function_name in ([^\n]+); do/);
  assert.ok(probe, "loop de verificação de autenticação existe");
  assert.deepEqual(
    probe[1].trim().split(/\s+/).sort(),
    [
      "radar-ai-claim-review",
      "radar-ai-tutor",
      "push-notifications",
      "radar-ai-training",
      "search-video-lessons",
      "study-question-explanation",
    ].sort(),
  );
  assert.ok(
    functionsJob.includes('function_name" = "study-question-explanation'),
  );
  assert.ok(
    functionsJob.includes('"attemptId":"00000000-0000-4000-8000-000000000001"'),
  );
});

test("as três funções sem JWT no gateway validam seus próprios controles sem escrita", () => {
  assert.ok(functionsJob.includes("functions/v1/question-factory"));
  assert.ok(functionsJob.includes('data \'{"mode":"repair_spacing"}\''));
  assert.ok(functionsJob.includes('if [ "$status" != "401" ]'));
  assert.ok(functionsJob.includes("functions/v1/diagnostics-ingest"));
  assert.ok(functionsJob.includes("Origin: https://edge-deploy-probe.invalid"));
  assert.ok(functionsJob.includes('if [ "$status" != "403" ]'));
  assert.ok(functionsJob.includes("functions/v1/push-queue-worker"));
  assert.ok(functionsJob.includes("sem token interno"));
});

test("a publicação exclusiva das Edge Functions exige autorização manual e preflight limpo", () => {
  const preflight = getJob(workflow, "supabase-migrations-preflight");

  assert.ok(workflow.includes("publish_edge_functions:"));
  assert.ok(workflow.includes("não aplica migrations nem publica o site"));
  assert.ok(
    preflight.includes(
      "inputs.release_production || inputs.publish_site || inputs.publish_edge_functions",
    ),
  );
  assert.ok(functionsJob.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(functionsJob.includes("inputs.publish_edge_functions"));
  assert.ok(functionsJob.includes("needs.build.result == 'success'"));
  assert.ok(
    functionsJob.includes(
      "needs.supabase-migrations-preflight.result == 'success'",
    ),
  );
  assert.ok(
    functionsJob.includes(
      "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    ),
  );
  assert.ok(
    functionsJob.includes(
      "inputs.release_production && needs.supabase-migrations.result == 'success'",
    ),
  );
  assert.ok(
    functionsJob.includes(
      "needs: [build, supabase-migrations-preflight, supabase-migrations]",
    ),
  );
  assert.ok(functionsJob.includes("timeout-minutes: 30"));
  assert.ok(!functionsJob.includes("supabase db push --yes"));
});
