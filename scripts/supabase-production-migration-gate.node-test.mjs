import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const [
  webWorkflow,
  androidWorkflow,
  viteConfig,
  mainActivity,
  playwrightConfig,
] = await Promise.all([
  readFile(
    new URL("../.github/workflows/build.yml", import.meta.url),
    "utf8",
  ),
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

test(
  "migrations de produção exigem execução manual e opção explicitamente habilitada",
  () => {
    const input = webWorkflow.slice(
      webWorkflow.indexOf("  workflow_dispatch:"),
      webWorkflow.indexOf("\n\npermissions:"),
    );
    const migrationJob = getJob(webWorkflow, "supabase-migrations");

    assert.ok(input.includes("release_production:"));
    assert.ok(input.includes("default: false"));
    assert.ok(
      migrationJob.includes("github.event_name == 'workflow_dispatch'"),
    );
    assert.ok(migrationJob.includes("inputs.release_production"));
    assert.ok(!migrationJob.includes("inputs.publish_site"));
    assert.ok(!migrationJob.includes("github.event_name == 'push'"));
    assert.ok(migrationJob.includes("supabase db push --yes"));
  },
);

test(
  "preflight detecta migrations pendentes em leitura e falha de forma fechada",
  () => {
    const preflight = getJob(webWorkflow, "supabase-migrations-preflight");

    assert.ok(preflight.includes("steps.detect-pending.outputs.pending"));
    assert.ok(preflight.includes("supabase db push --dry-run"));
    assert.ok(preflight.includes("Would push these migrations:"));
    assert.ok(preflight.includes("Remote database is up to date."));
    assert.ok(preflight.includes("Resposta inesperada do Supabase CLI"));
    assert.ok(!preflight.includes("supabase db push --yes"));
  },
);

test(
  "GitHub Pages permite publicação manual isolada quando o preflight está limpo",
  () => {
    const input = webWorkflow.slice(
      webWorkflow.indexOf("  workflow_dispatch:"),
      webWorkflow.indexOf("\n\npermissions:"),
    );
    const deploy = getJob(webWorkflow, "deploy");

    assert.ok(input.includes("release_production:"));
    assert.ok(input.includes("publish_site:"));
    assert.ok(input.includes("default: false"));
    assert.ok(deploy.includes("github.event_name == 'workflow_dispatch'"));
    assert.ok(deploy.includes("inputs.release_production"));
    assert.ok(deploy.includes("inputs.publish_site"));
    assert.ok(
      deploy.includes("needs.supabase-migrations.result == 'success'"),
    );
    assert.ok(
      deploy.includes(
        "needs.supabase-migrations-preflight.outputs.pending == 'false'",
      ),
    );
    assert.ok(!deploy.includes("github.event_name == 'push'"));
    assert.ok(
      deploy.includes(
        "needs: [build, supabase-migrations-preflight, supabase-migrations]",
      ),
    );
  },
);

test(
  "Vite, Android e smoke pós-deploy usam o caminho do repositório renomeado",
  () => {
    const pagesUrl = "https://dagamavasco170-lang.github.io/AprovaTrilha/";
    assert.ok(viteConfig.includes('? "/AprovaTrilha/" : "/")'));
    assert.ok(mainActivity.includes(`HOME_URL = "${pagesUrl}"`));
    assert.ok(mainActivity.includes('HOME_PATH = "/AprovaTrilha/"'));
    assert.ok(
      playwrightConfig.includes(
        'GITHUB_ACTIONS === "true" ? "/AprovaTrilha/" : "/"',
      ),
    );
    assert.ok(
      webWorkflow.includes('grep -q "/AprovaTrilha/assets/" dist/index.html'),
    );
    assert.ok(webWorkflow.includes(`PLAYWRIGHT_BASE_URL: ${pagesUrl}`));
  },
);

test(
  "Edge Functions podem ser atualizadas isoladamente sem aplicar migrations",
  () => {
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
  },
);

test(
  "release Android é bloqueada até o histórico remoto de migrations estar sincronizado",
  () => {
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
  },
);

test(
  "a CI principal não aguarda mais uma implantação automática da Vercel",
  () => {
    assert.ok(!webWorkflow.includes("vercel-production-test:"));
    assert.ok(!webWorkflow.includes("vercel-production-gate:"));
  },
);
