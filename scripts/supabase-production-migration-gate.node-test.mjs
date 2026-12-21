import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [webWorkflow, androidWorkflow] = await Promise.all([
  readFile(new URL("../.github/workflows/build.yml", import.meta.url), "utf8"),
  readFile(
    new URL("../.github/workflows/android-release.yml", import.meta.url),
    "utf8",
  ),
]);

function getJob(source, name) {
  const start = source.indexOf(`  ${name}:\n`);
  assert.notEqual(start, -1, `workflow job "${name}" exists`);
  const remainder = source.slice(start);
  const nextJob = remainder.search(/\n  [a-z0-9_-]+:\n/);
  return nextJob === -1 ? remainder : remainder.slice(0, nextJob);
}

test("migrations de produção exigem execução manual e opção explicitamente habilitada", () => {
  const input = webWorkflow.slice(
    webWorkflow.indexOf("  workflow_dispatch:"),
    webWorkflow.indexOf("\n\npermissions:"),
  );
  const migrationJob = getJob(webWorkflow, "supabase-migrations");

  assert.ok(input.includes("release_production:"));
  assert.ok(input.includes("default: false"));
  assert.ok(migrationJob.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(migrationJob.includes("inputs.release_production"));
  assert.ok(!migrationJob.includes("github.event_name == 'push'"));
  assert.ok(migrationJob.includes("supabase db push --yes"));
});

test("preflight detecta migrations pendentes em leitura e falha de forma fechada", () => {
  const preflight = getJob(webWorkflow, "supabase-migrations-preflight");

  assert.ok(preflight.includes("steps.detect-pending.outputs.pending"));
  assert.ok(preflight.includes("supabase db push --dry-run"));
  assert.ok(preflight.includes("Would push these migrations:"));
  assert.ok(preflight.includes("Remote database is up to date."));
  assert.ok(preflight.includes("Resposta inesperada do Supabase CLI"));
  assert.ok(!preflight.includes("supabase db push --yes"));
});

test("push na main só publica o GitHub Pages quando não há migrations pendentes", () => {
  const deploy = getJob(webWorkflow, "deploy");

  assert.ok(
    deploy.includes(
      "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    ),
  );
  assert.ok(deploy.includes("needs.supabase-migrations.result == 'success'"));
  assert.ok(deploy.includes("github.event_name == 'push'"));
  assert.ok(
    deploy.includes(
      "needs: [build, supabase-migrations-preflight, supabase-migrations]",
    ),
  );
});

test("Edge Functions podem ser atualizadas isoladamente sem aplicar migrations", () => {
  const preflight = getJob(webWorkflow, "supabase-migrations-preflight");
  const migrations = getJob(webWorkflow, "supabase-migrations");
  const functions = getJob(webWorkflow, "supabase-functions");

  assert.ok(
    preflight.includes(
      "inputs.release_production || inputs.publish_edge_functions",
    ),
  );
  assert.ok(migrations.includes("inputs.release_production"));
  assert.ok(!migrations.includes("inputs.publish_edge_functions"));
  assert.ok(functions.includes("inputs.publish_edge_functions"));
  assert.ok(
    functions.includes(
      "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    ),
  );
  assert.ok(
    functions.includes("needs.supabase-migrations.result == 'success'"),
  );
  assert.ok(
    functions.includes(
      "needs: [build, supabase-migrations-preflight, supabase-migrations]",
    ),
  );
  assert.ok(!functions.includes("supabase db push --yes"));
});

test("release Android é bloqueada até o histórico remoto de migrations estar sincronizado", () => {
  const preflight = getJob(androidWorkflow, "supabase-migrations-preflight");
  const release = getJob(androidWorkflow, "publish-release");

  assert.ok(preflight.includes("supabase db push --dry-run"));
  assert.ok(preflight.includes("Would push these migrations:"));
  assert.ok(preflight.includes("Remote database is up to date."));
  assert.ok(!preflight.includes("supabase db push --yes"));
  assert.ok(
    release.includes(
      "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    ),
  );
  assert.match(
    release,
    /needs:\s*\[freshness,\s*android-build,\s*android-smoke,\s*supabase-migrations-preflight\]/,
  );
});

test("Vercel Git deployment promotion requires CI and a safe Supabase migration state", () => {
  const gate = getJob(webWorkflow, "vercel-production-gate");

  assert.ok(gate.includes("name: Vercel Production Migration & CI Gate"));
  assert.ok(gate.includes("always()"));
  assert.match(
    gate,
    /needs:\s*\[\s*test,\s*code-quality,\s*build,\s*supabase-migrations-preflight,\s*supabase-migrations,\s*\]/,
  );
  assert.ok(gate.includes("github.event_name == 'pull_request'"));
  assert.ok(gate.includes("github.event_name == 'push'"));
  assert.ok(
    gate.includes(
      "PENDING_MIGRATIONS: ${{ needs.supabase-migrations-preflight.outputs.pending }}",
    ),
  );
  assert.ok(gate.includes('[[ "$PENDING_MIGRATIONS" != "false" ]]'));
  assert.ok(
    gate.includes(
      'require_success "explicitly authorized production migration" "$MIGRATION_RESULT"',
    ),
  );
  assert.ok(gate.includes('"$RELEASE_PRODUCTION" == "true"'));
  assert.ok(gate.includes("statuses: write"));
  assert.ok(gate.includes("id: verify-gate"));
  assert.ok(gate.includes("uses: actions/github-script@v7"));
  assert.ok(
    gate.includes("if: always() && github.event_name == 'pull_request'"),
  );
  assert.ok(gate.includes("sha: context.payload.pull_request.head.sha"));
  assert.ok(gate.includes("state: gatePassed ? 'pending' : 'failure'"));
  assert.ok(gate.includes("if: always() && github.event_name == 'push'"));
  assert.ok(gate.includes("sha: context.sha"));
  assert.ok(
    gate.includes("if: always() && github.event_name == 'workflow_dispatch'"),
  );
  assert.ok(
    gate.includes(
      "context: 'Vercel - editalradar: Vercel Production Migration & CI Gate'",
    ),
  );
});
