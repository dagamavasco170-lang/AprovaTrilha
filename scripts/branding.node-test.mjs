import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL("../" + path, import.meta.url), "utf8");

const assertIncludes = (source, value) => {
  assert.ok(source.includes(value), "Expected source to include: " + value);
};

const [
  index,
  manifestText,
  favicon,
  pwaIcon,
  vite,
  playwrightConfig,
  buildWorkflow,
  failureAlertWorkflow,
  ciFailureReportWorkflow,
  androidWorkflow,
  androidApkWorkflow,
  androidManifest,
  androidGradle,
  androidAppName,
  mainActivity,
  nativeHeader,
  messagingService,
  appUpdateManager,
  pushTitleTest,
  smokeScript,
  rootReadme,
  androidReadme,
  deployGuide,
  license,
  appSource,
  pushNotifications,
] = await Promise.all([
  read("index.html"),
  read("public/manifest.webmanifest"),
  read("public/favicon.svg"),
  read("public/pwa-icon.svg"),
  read("vite.config.js"),
  read("playwright.config.js"),
  read(".github/workflows/build.yml"),
  read(".github/workflows/automation-failure-alert.yml"),
  read(".github/workflows/ci-failure-report.yml"),
  read(".github/workflows/android-release.yml"),
  read(".github/workflows/android-apk.yml"),
  read("android/app/src/main/AndroidManifest.xml"),
  read("android/app/build.gradle.kts"),
  read("android/app/src/main/res/values/strings.xml"),
  read("android/app/src/main/java/br/com/editalradar/app/MainActivity.kt"),
  read("android/app/src/main/java/br/com/editalradar/app/NativeHeader.kt"),
  read(
    "android/app/src/main/java/br/com/editalradar/app/EditalRadarMessagingService.kt",
  ),
  read("android/app/src/main/java/br/com/editalradar/app/AppUpdateManager.kt"),
  read(
    "android/app/src/test/java/br/com/editalradar/app/PushNotificationContentTest.kt",
  ),
  read("scripts/android-emulator-smoke.sh"),
  read("README.md"),
  read("android/README.md"),
  read("DEPLOY_VERCEL.md"),
  read("LICENSE"),
  read("src/App.jsx"),
  read("supabase/functions/push-notifications/index.ts"),
]);

test("Playwright local usa o mesmo subcaminho de marca configurado no Vite", () => {
  assertIncludes(
    vite,
    '(process.env.GITHUB_ACTIONS === "true" ? "/AprovaTrilha/" : "/")',
  );
  assertIncludes(
    playwrightConfig,
    'process.env.GITHUB_ACTIONS === "true" ? "/AprovaTrilha/" : "/"',
  );
  assert.doesNotMatch(playwrightConfig, /\/editalradar\//);
});

test("documento inicial e PWA identificam AprovaTrilha", () => {
  const manifest = JSON.parse(manifestText);
  assertIncludes(index, "<title>AprovaTrilha | Concursos e preparação</title>");
  assertIncludes(index, 'apple-mobile-web-app-title" content="AprovaTrilha"');
  assert.ok(manifest.name.startsWith("AprovaTrilha"));
  assert.equal(manifest.short_name, "AprovaTrilha");
  assertIncludes(manifest.description, "do edital à aprovação");
  assertIncludes(favicon, 'fill="#12364b"');
  assertIncludes(pwaIcon, 'fill="#12364b"');
});

test("Android apresenta a marca nova sem trocar applicationId ou callback OAuth", () => {
  assertIncludes(
    androidAppName,
    '<string name="app_name">AprovaTrilha</string>',
  );
  assertIncludes(androidManifest, 'android:label="@string/app_name"');
  assertIncludes(androidGradle, 'applicationId = "br.com.editalradar.app"');
  assertIncludes(androidManifest, 'android:scheme="editalradar"');
  assertIncludes(androidReadme, "editalradar://auth-callback");
  assertIncludes(
    mainActivity,
    'HOME_URL = "https://dagamavasco170-lang.github.io/AprovaTrilha/"',
  );
  assertIncludes(mainActivity, 'HOME_PATH = "/AprovaTrilha/"');
  assertIncludes(nativeHeader, "AprovaTrilha");
  assertIncludes(nativeHeader, "Carregando AprovaTrilha: $progressPercent%");
  assertIncludes(messagingService, '?: "AprovaTrilha"');
  assertIncludes(messagingService, '.replace("EditalRadar", "AprovaTrilha")');
  assertIncludes(pushTitleTest, 'assertEquals("AprovaTrilha"');
  assertIncludes(
    pushTitleTest,
    'resolvePushNotificationTitle("Teste de notificações do EditalRadar", null)',
  );
  assertIncludes(appSource, "Notificações do AprovaTrilha");
  assertIncludes(appSource, '<span className="brand-mark">A</span>');
  assertIncludes(
    appSource,
    '<span>Aprova<span className="brand-light">Trilha</span>',
  );
  assertIncludes(mainActivity, '"Conteúdo do AprovaTrilha"');
  assert.ok(
    !mainActivity.includes(
      'HOME_URL = "https://dagamavasco170-lang.github.io/editalradar/',
    ),
  );
  assert.ok(!mainActivity.includes('HOME_PATH = "/editalradar/'));
  assert.ok(!mainActivity.includes("Conteúdo do EditalRadar"));
});

test("GitHub Pages, Vite, smoke test e documentação usam o novo slug", () => {
  assertIncludes(vite, '"/AprovaTrilha/"');
  assertIncludes(buildWorkflow, "/AprovaTrilha/assets/");
  assertIncludes(
    buildWorkflow,
    "https://dagamavasco170-lang.github.io/AprovaTrilha/",
  );
  assertIncludes(
    mainActivity,
    "https://dagamavasco170-lang.github.io/AprovaTrilha/",
  );
  assertIncludes(
    smokeScript,
    "https://api.github.com/repos/dagamavasco170-lang/AprovaTrilha/releases?per_page=50",
  );
  assertIncludes(
    smokeScript,
    "https://github.com/dagamavasco170-lang/editalradar/releases/download/",
  );
  assertIncludes(deployGuide, "github.io/AprovaTrilha/");
  assertIncludes(
    deployGuide,
    "não redireciona automaticamente URLs de sites de projeto do Pages",
  );
  assert.ok(!buildWorkflow.includes("github.io/editalradar/"));
});

test("próximas releases e notificações usam AprovaTrilha", () => {
  assertIncludes(androidWorkflow, "AprovaTrilha-Android-v${APP_VERSION}.apk");
  assertIncludes(androidWorkflow, "AprovaTrilha Android v");
  assertIncludes(failureAlertWorkflow, "Test, build and deploy AprovaTrilha");
  assertIncludes(failureAlertWorkflow, "Build AprovaTrilha Android APK");
  assertIncludes(
    ciFailureReportWorkflow,
    "Build and publish AprovaTrilha Android release",
  );
  assertIncludes(androidApkWorkflow, "name: Build AprovaTrilha Android APK");
  assertIncludes(
    smokeScript,
    "release-assets/AprovaTrilha-Android-v${APP_VERSION}.apk",
  );
  assertIncludes(messagingService, '"Atualizações do AprovaTrilha"');
});

test("atualizador instala a release nova e mantém a transição da versão antiga", () => {
  assertIncludes(
    appUpdateManager,
    "https://api.github.com/repos/dagamavasco170-lang/AprovaTrilha/releases/latest",
  );
  assertIncludes(
    appUpdateManager,
    'val currentName = "AprovaTrilha-Android-v$versionName.apk"',
  );
  assertIncludes(
    appUpdateManager,
    'listOf(currentName, "EditalRadar-Android-v$versionName.apk")',
  );
  assertIncludes(appUpdateManager, "LEGACY_EDITALRADAR_RELEASE_ASSET_PREFIX");
  assertIncludes(appUpdateManager, 'versionName == "1.3.1801"');
});

test("documentação usa a marca nova e mantém o nome do APK histórico", () => {
  assert.ok(rootReadme.startsWith("# AprovaTrilha"));
  assertIncludes(rootReadme, "dagamavasco170-lang/AprovaTrilha");
  assertIncludes(rootReadme, "EditalRadar-Android-v1.3.1801.apk");
  assert.ok(androidReadme.startsWith("# AprovaTrilha Android"));
  assertIncludes(androidReadme, "br.com.editalradar.app");
  assert.ok(
    license.startsWith(
      "# LICENÇA PROPRIETÁRIA COM CÓDIGO-FONTE PÚBLICO — APROVATRILHA",
    ),
  );
});

test("documenta a migração manual única do Android após o redirecionamento do repositório", () => {
  for (const source of [rootReadme, androidReadme]) {
    assertIncludes(source, "redirecionamento HTTP 301");
    assertIncludes(source, "sem desinstalar");
    assertIncludes(
      source,
      "https://github.com/dagamavasco170-lang/AprovaTrilha/releases/latest",
    );
  }
});

test("notificações usam a nova marca e não expõem mensagens internas de erro", () => {
  assertIncludes(pushNotifications, "Teste de notificações do AprovaTrilha");
  assertIncludes(
    pushNotifications,
    "Este aviso foi entregue com o AprovaTrilha em segundo plano.",
  );
  assert.match(
    pushNotifications,
    /error: "Não foi possível autenticar a solicitação\."/,
  );
  assert.match(
    pushNotifications,
    /error: "Não foi possível processar a notificação\."/,
  );
  assert.doesNotMatch(
    pushNotifications,
    /error: error instanceof Error \? error\.message : String\(error\)/,
  );
  assert.doesNotMatch(
    pushNotifications,
    /error: \(error instanceof Error \? error\.message : String\(error\)\)\.slice/,
  );
});
