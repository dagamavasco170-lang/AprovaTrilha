import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");

const vite = read("../vite.config.js");
const playwright = read("../playwright.config.js");
const android = read(
  "../android/app/src/main/java/br/com/editalradar/app/MainActivity.kt",
);
const workflow = read("../.github/workflows/build.yml");

const pagesPath = "/AprovaTrilha/";
const pagesUrl = `https://dagamavasco170-lang.github.io${pagesPath}`;

test(
  "Vite, Playwright and Android use the repository's GitHub Pages path",
  () => {
    assert.ok(
      vite.includes(`GITHUB_ACTIONS === "true" ? "${pagesPath}" : "/"`),
    );
    assert.ok(
      playwright.includes(`GITHUB_ACTIONS === "true" ? "${pagesPath}" : "/"`),
    );
    assert.ok(android.includes(`HOME_URL = "${pagesUrl}"`));
    assert.ok(android.includes(`HOME_PATH = "${pagesPath}"`));
  },
);

test(
  "Pages build and post-deploy smoke test target the same repository path",
  () => {
    assert.ok(
      workflow.includes(`grep -q "${pagesPath}assets/" dist/index.html`),
    );
    assert.equal(
      workflow.split(`PLAYWRIGHT_BASE_URL: ${pagesUrl}`).length - 1,
      2,
    );
  },
);

test(
  "GitHub Pages publication has an explicit opt-in independent of migrations",
  () => {
    assert.ok(workflow.includes("      publish_github_pages:"));
    assert.ok(workflow.includes("inputs.publish_github_pages"));
    const migrationsJob = workflow
      .split("\n  supabase-migrations:\n")[1]
      .split("\n  supabase-functions:\n")[0];
    const deployJob = workflow.split("\n  deploy:\n")[1];
    const migrationSuccessCondition = [
      "(inputs.release_production &&",
      "needs.supabase-migrations.result == 'success')",
    ].join(" ");

    assert.ok(migrationsJob.includes("inputs.release_production"));
    assert.ok(!migrationsJob.includes("publish_github_pages"));
    assert.ok(deployJob.includes("inputs.publish_github_pages"));
    assert.ok(
      deployJob.includes(
        "needs.supabase-migrations-preflight.outputs.pending == 'false'",
      ),
    );
    assert.ok(deployJob.includes(migrationSuccessCondition));
    assert.ok(deployJob.includes("github.event_name == 'workflow_dispatch'"));
  },
);
