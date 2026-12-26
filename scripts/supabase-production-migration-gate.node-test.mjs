import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolveGitHubPagesBasePath } from "./github-pages-path.mjs";

const [
  webWorkflow,
  androidWorkflow,
  viteConfig,
  mainActivity,
  playwrightConfig,
] = await Promise.all([
  readFile(new URL("../.github/workflows/build.yml", import.meta.url), "utf8"),
  readFile(
    new URL("../.github/workflows/android-release.yml", import.meta.url),
    "utf8",
  ),
  readFile(new URL("../vite.config.js", import.meta.url), "utf8"),
  readFile(
    new URL(
      "../android/app/src/main/java/br/com/editalradar/app/MainActivity.kt",
      import.meta.url,
    ),
    "utf8",
  ),
  readFile(new URL("../playwright.config.js", import.meta.url), "utf8"),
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
  assert.ok(!migrationJob.includes("inputs.publish_site"));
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

test("GitHub Pages publica mudanças web na main somente após build e preflight limpo", () => {
  const input = webWorkflow.slice(
    webWorkflow.indexOf("  workflow_dispatch:"),
    webWorkflow.indexOf("\n\npermissions:"),
  );
  const deploy = getJob(webWorkflow, "deploy");

  assert.ok(input.includes("release_production:"));
  assert.ok(input.includes("publish_site:"));
  assert.ok(input.includes("default: false"));
  assert.ok(deploy.includes("github.ref == 'refs/heads/main'"));
  assert.ok(deploy.includes("needs.build.result == 'success'"));
  assert.ok(
    deploy.includes("needs.build.outputs.web_deploy_required == 'true'"),
  );
  assert.ok(
    deploy.includes(
      "needs.supabase-migrations-preflight.result == 'success'",
    ),
  );
  assert.ok(deploy.includes("github.event_name == 'push'"));
  assert.ok(
    deploy.includes(
      "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    ),
  );
  assert.ok(deploy.includes("github.event_name == 'workflow_dispatch'"));
  assert.ok(deploy.includes("inputs.release_production"));
  assert.ok(deploy.includes("inputs.publish_site"));
  assert.ok(deploy.includes("needs.supabase-migrations.result == 'success'"));
  assert.ok(
    deploy.includes(
      "needs: [build, supabase-migrations-preflight, supabase-migrations]",
    ),
  );
});

test("GitHub Pages, Playwright e Android seguem o slug atual do repositório", () => {
  const pagesUrl = "https://dagamavasco170-lang.github.io/editalradar/";
  assert.equal(
    resolveGitHubPagesBasePath({
      githubActions: true,
      repository: "dagamavasco170-lang/editalradar",
    }),
    "/editalradar/",
  );
  assert.equal(
    resolveGitHubPagesBasePath({
      githubActions: true,
      repository: "dagamavasco170-lang/CerneConcursos",
    }),
    "/CerneConcursos/",
  );
  assert.equal(resolveGitHubPagesBasePath({ githubActions: false }), "/");
  assert.equal(
    resolveGitHubPagesBasePath({
      githubActions: true,
      repository: "dagamavasco170-lang/editalradar",
      override: "/preview/",
    }),
    "/preview/",
  );
  assert.throws(
    () =>
      resolveGitHubPagesBasePath({
        githubActions: true,
        repository: "dagamavasco170-lang/../private",
      }),
    /GITHUB_REPOSITORY possui formato inválido/,
  );
  assert.ok(viteConfig.includes("resolveGitHubPagesBasePath()"));
  assert.ok(mainActivity.includes(`HOME_URL = "${pagesUrl}"`));
  assert.ok(mainActivity.includes('HOME_PATH = "/editalradar/"'));
  assert.ok(playwrightConfig.includes("resolveGitHubPagesBasePath()"));
  assert.ok(webWorkflow.includes('asset_prefix="/${repository_name}/assets/"'));
  assert.ok(
    webWorkflow.includes('grep -Fq -- "$asset_prefix" dist/index.html'),
  );
  const deploymentUrlBinding =
    "PLAYWRIGHT_BASE_URL: ${{ steps.deployment.outputs.page_url }}";
  assert.equal(webWorkflow.split(deploymentUrlBinding).length - 1, 2);
  assert.doesNotMatch(
    webWorkflow,
    /AprovaTrilha|dagamavasco170-lang\.github\.io\//,
  );
});

test("Edge Functions podem ser atualizadas isoladamente sem aplicar migrations", () => {
  const preflight = getJob(webWorkflow, "supabase-migrations-preflight");
  const migrations = getJob(webWorkflow, "supabase-migrations");
  const functions = getJob(webWorkflow, "supabase-functions");

  assert.ok(
    preflight.includes(
      "inputs.release_production || inputs.publish_site || inputs.publish_edge_functions",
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

test("preflight Android só consulta migrations quando há release nativa inédita", () => {
  const preflight = getJob(androidWorkflow, "supabase-migrations-preflight");

  assert.ok(preflight.includes("needs: [freshness, android-build]"));
  assert.ok(
    preflight.includes(
      "needs.android-build.outputs.release_required == 'true'",
    ),
  );
  assert.ok(
    preflight.includes(
      "https://api.supabase.com/v1/projects/$SUPABASE_PROJECT_REF/config/database/pooler",
    ),
  );
  assert.ok(preflight.includes("scripts/supabase-session-pooler.mjs"));
  assert.ok(
    preflight.includes(
      'supabase migration list --remote="$SUPABASE_SESSION_POOLER_URL"',
    ),
  );
  assert.ok(
    preflight.includes(
      'supabase db push --dry-run --remote="$SUPABASE_SESSION_POOLER_URL"',
    ),
  );
  assert.ok(!preflight.includes('--remote="$SUPABASE_PROJECT_REF"'));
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

test("a CI principal não aguarda mais uma implantação automática da Vercel", () => {
  assert.ok(!webWorkflow.includes("vercel-production-test:"));
  assert.ok(!webWorkflow.includes("vercel-production-gate:"));
});
