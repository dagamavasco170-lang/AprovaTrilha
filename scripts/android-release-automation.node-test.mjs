import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const readProjectFile = (path) =>
  readFile(new URL(path, import.meta.url), "utf8");

const [
  androidWorkflow,
  webWorkflow,
  androidSmokeScript,
  vercelWorkflow,
  androidUpdateManager,
] = await Promise.all([
  readProjectFile("../.github/workflows/android-release.yml"),
  readProjectFile("../.github/workflows/build.yml"),
  readProjectFile("./android-emulator-smoke.sh"),
  readProjectFile("../.github/workflows/vercel-production-release.yml"),
  readProjectFile(
    "../android/app/src/main/java/br/com/editalradar/app/AppUpdateManager.kt",
  ),
]);

const assertIncludes = (source, fragments) => {
  for (const fragment of fragments) {
    assert.ok(source.includes(fragment));
  }
};

const assertExcludes = (source, fragments) => {
  for (const fragment of fragments) {
    assert.ok(!source.includes(fragment));
  }
};

test("Android gera uma versão única e crescente em cada push na main", () => {
  assertIncludes(androidWorkflow, [
    "Calculate Android release version automatically",
    "patch = 1000 + run_number",
    "version[0] * 1_000_000 + version[1] * 1_000 + version[2]",
    "code > 2_100_000_000",
    "branches: [main]",
    "group: editalradar-android-release-${{ github.run_id }}",
    "cancel-in-progress: false",
    "versionName",
    "versionCode",
  ]);
});

test("Android publica automaticamente alterações nativas inéditas após todos os gates", () => {
  assertIncludes(androidWorkflow, [
    "push:",
    "branches: [main]",
    "Detect unreleased Android changes since last release tag",
    'if [ "$GITHUB_EVENT_NAME" = "push" ]; then',
    "android/app/src/",
    "Upload build artifacts",
    "Build verification APK when signing is not configured",
    "Build permanently signed APK and AAB",
    "release_required:",
    "needs.android-build.outputs.release_required == 'true'",
    "needs.supabase-migrations-preflight.result == 'success'",
    "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    "needs.android-build.outputs.release_ready == 'true'",
    "needs.android-smoke.result == 'success'",
    "github.event_name == 'push'",
    "uses: softprops/action-gh-release@v3",
    "tag_name: android-v${{ needs.android-build.outputs." + "version_name }}",
    "github.event_name != 'pull_request'",
    "id: freshness",
    'core.setOutput("is_latest", String(isLatest))',
    "make_latest: ${{ steps.freshness.outputs.is_latest }}",
    "steps.freshness.outputs.is_latest == 'true'",
  ]);

  assertExcludes(androidWorkflow, [
    "workflow_dispatch:",
    "inputs.publish_release",
    "Publicar APK/AAB manualmente",
    "github.event_name == 'workflow_dispatch'",
  ]);

  const publishReleaseJob =
    androidWorkflow.split("\\n  publish-release:\\n")[1] || "";
  const conditionStart = publishReleaseJob.indexOf("    if: >-\\n");
  const conditionEnd = publishReleaseJob.indexOf(
    "\\n    runs-on:",
    conditionStart,
  );
  const publishReleaseCondition =
    conditionStart >= 0 && conditionEnd > conditionStart
      ? publishReleaseJob.slice(conditionStart, conditionEnd)
      : "";

  assert.ok(
    publishReleaseCondition.length > 0,
    "publish-release must declare an explicit condition",
  );
  assertIncludes(publishReleaseCondition, [
    "github.event_name == 'push'",
    "needs.android-build.outputs.release_required == 'true'",
    "needs.supabase-migrations-preflight.result == 'success'",
    "needs.supabase-migrations-preflight.outputs.pending == 'false'",
    "needs.android-build.outputs.release_ready == 'true'",
    "needs.android-smoke.result == 'success'",
  ]);
  assertExcludes(publishReleaseCondition, [
    "workflow_dispatch",
    "inputs.publish_release",
  ]);
});

test("Vercel production é manual e valida deployment staged", () => {
  assertIncludes(vercelWorkflow, [
    "workflow_dispatch:",
    "confirm_production:",
    "default: no",
    "inputs.confirm_production == 'deploy'",
    "vercel deploy --prebuilt --prod --skip-domain",
    'vercel promote "$DEPLOYMENT_URL"',
  ]);
  assertExcludes(webWorkflow, [
    "Verificar produção na Vercel automaticamente",
    "vercel-production-test:",
    "vercel-production-gate:",
  ]);
});

test("release smoke autentica a API sem expor token em URLs", () => {
  assertIncludes(androidWorkflow, ["GH_TOKEN: ${{ github.token }}"]);
  assertIncludes(androidSmokeScript, [
    ': "${GH_TOKEN:?GH_TOKEN é obrigatório para consultar releases ' +
      'no smoke de atualização}"',
    '--header "Authorization: Bearer ${GH_TOKEN}"',
    '--header "Accept: application/vnd.github+json"',
  ]);
});

test("smoke localiza a release anterior usando a identidade atual do repositório", () => {
  assertIncludes(androidSmokeScript, [
    ': "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY é obrigatório para localizar as releases do repositório atual}"',
    '"https://api.github.com/repos/${GITHUB_REPOSITORY}/releases?per_page=50"',
    'python3 - "$APP_VERSION" "$RELEASES_FILE" "$GITHUB_REPOSITORY"',
    "repository = sys.argv[3]",
    're.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", repository)',
    "allowed_repository_slugs = {",
    "def is_official_release_asset_url(value, asset_name):",
    "path_parts[1] in allowed_repository_slugs",
    "path_parts[4] == tag",
    "path_parts[5] == asset_name",
  ]);
  assertExcludes(androidSmokeScript, ["dagamavasco170-lang/editalradar"]);
});

test("atualizador mantém compatibilidade durante a renomeação temporária do mesmo repositório", () => {
  assertIncludes(androidUpdateManager, [
    '"https://api.github.com/repos/dagamavasco170-lang/editalradar/releases/latest"',
    '"https://api.github.com/repositories/1466466825/releases/latest"',
    '"https://github.com/dagamavasco170-lang/editalradar/releases/download/"',
    '"https://github.com/dagamavasco170-lang/CerneConcursos/releases/download/"',
    "private fun openLatestReleaseApiConnection(): HttpURLConnection",
    "private fun isOfficialApiRedirect(value: String): Boolean",
    'parsed.path == "/repositories/1466466825/releases/latest"',
    "instanceFollowRedirects = false",
    "followedRedirect = true",
    "RELEASE_ASSET_PREFIXES.any(value::startsWith)",
  ]);
  assertExcludes(androidUpdateManager, [
    '"https://github.com/dagamavasco170-lang/AprovaTrilha/releases/download/"',
    "instanceFollowRedirects = true",
    "https://api.github.com/repos/editalradar/",
  ]);
});
