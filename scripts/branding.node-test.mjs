import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");

const [
  index,
  manifestText,
  favicon,
  pwaIcon,
  vite,
  buildWorkflow,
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
  pushFunction,
  smokeScript,
  rootReadme,
  androidReadme,
  deployGuide,
  license,
  issueReport,
  appSource
] = await Promise.all([
  read("index.html"),
  read("public/manifest.webmanifest"),
  read("public/favicon.svg"),
  read("public/pwa-icon.svg"),
  read("vite.config.js"),
  read(".github/workflows/build.yml"),
  read(".github/workflows/android-release.yml"),
  read(".github/workflows/android-apk.yml"),
  read("android/app/src/main/AndroidManifest.xml"),
  read("android/app/build.gradle.kts"),
  read("android/app/src/main/res/values/strings.xml"),
  read("android/app/src/main/java/br/com/editalradar/app/MainActivity.kt"),
  read("android/app/src/main/java/br/com/editalradar/app/NativeHeader.kt"),
  read("android/app/src/main/java/br/com/editalradar/app/EditalRadarMessagingService.kt"),
  read("android/app/src/main/java/br/com/editalradar/app/AppUpdateManager.kt"),
  read("android/app/src/test/java/br/com/editalradar/app/PushNotificationContentTest.kt"),
  read("supabase/functions/push-notifications/index.ts"),
  read("scripts/android-emulator-smoke.sh"),
  read("README.md"),
  read("android/README.md"),
  read("DEPLOY_VERCEL.md"),
  read("LICENSE"),
  read("scripts/source-monitor-issue-report.mjs"),
  read("src/App.jsx")
]);

test("documento inicial e PWA identificam AprovaTrilha", () => {
  const manifest = JSON.parse(manifestText);
  assert.match(index, /<title>AprovaTrilha \| Concursos e preparação<\/title>/);
  assert.match(index, /apple-mobile-web-app-title" content="AprovaTrilha"/);
  assert.match(manifest.name, /^AprovaTrilha/);
  assert.equal(manifest.short_name, "AprovaTrilha");
  assert.match(manifest.description, /do edital à aprovação/i);
  assert.match(favicon, /fill="#12364b"/);
  assert.match(pwaIcon, /fill="#12364b"/);
});

test("Android apresenta a marca nova sem trocar applicationId ou callback OAuth", () => {
  assert.match(androidAppName, /<string name="app_name">AprovaTrilha<\/string>/);
  assert.match(androidManifest, /android:label="@string\/app_name"/);
  assert.match(androidGradle, /applicationId\s*=\s*"br\.com\.editalradar\.app"/);
  assert.match(androidManifest, /android:scheme="editalradar"/);
  assert.ok(androidReadme.includes("editalradar://auth-callback"));
  assert.match(mainActivity, /HOME_URL = "https:\/\/dagamavasco170-lang\.github\.io\/AprovaTrilha\//);
  assert.match(mainActivity, /HOME_PATH = "\/AprovaTrilha\//);
  assert.match(nativeHeader, /AprovaTrilha/);
  assert.match(messagingService, /\?: "AprovaTrilha"/);
  assert.match(pushTitleTest, /assertEquals\("AprovaTrilha"/);
  assert.match(appSource, /Notificações do AprovaTrilha/);
  assert.match(appSource, /brand-mark">A/);
  assert.match(appSource, /Aprova<span className="brand-light">Trilha/);
  assert.match(mainActivity, /"Conteúdo do AprovaTrilha"/);
  assert.doesNotMatch(
    mainActivity,
    /HOME_URL = "https:\/\/dagamavasco170-lang\.github\.io\/editalradar\/|HOME_PATH = "\/editalradar\/|Conteúdo do EditalRadar|Verificar atualizações do EditalRadar|EditalRadar • pronto|EditalRadar • disponível offline|Atualizações do EditalRadar|EditalRadar Android |EditalRadar • conectado/,
  );
});

test("GitHub Pages, Vite, smoke test e documentação usam o novo slug", () => {
  assert.match(vite, /"\/AprovaTrilha\//);
  assert.match(buildWorkflow, /\/AprovaTrilha\/assets\//);
  assert.match(buildWorkflow, /https:\/\/dagamavasco170-lang\.github\.io\/AprovaTrilha\//);
  assert.match(mainActivity, /HOME_URL = "https:\/\/dagamavasco170-lang\.github\.io\/AprovaTrilha\//);
  assert.match(smokeScript, /api\.github\.com\/repos\/dagamavasco170-lang\/AprovaTrilha\/releases/);
  assert.match(deployGuide, /github\.io\/AprovaTrilha\//);
  assert.match(deployGuide, /não redireciona automaticamente URLs de sites de projeto do Pages/);
  assert.doesNotMatch(buildWorkflow, /github\.io\/editalradar\//);
  assert.doesNotMatch(smokeScript, /dagamavasco170-lang\/editalradar\/releases/);
});

test("próximas releases e notificações usam AprovaTrilha", () => {
  assert.match(androidWorkflow, /AprovaTrilha-Android-v\$\{APP_VERSION\}\.apk/);
  assert.match(androidWorkflow, /AprovaTrilha Android v/);
  assert.match(androidApkWorkflow, /name: Build AprovaTrilha Android APK/);
  assert.match(smokeScript, /release-assets\/AprovaTrilha-Android-v\$\{APP_VERSION\}\.apk/);
  assert.match(messagingService, /Atualizações do AprovaTrilha/);
  assert.match(pushFunction, /Teste de notificações do AprovaTrilha/);
  assert.match(pushFunction, /Este aviso foi entregue com o AprovaTrilha em segundo plano/);
  assert.match(issueReport, /catálogo do AprovaTrilha/);
});

test("atualizador instala a release nova e mantém a transição da versão antiga", () => {
  assert.match(appUpdateManager, /api\.github\.com\/repos\/dagamavasco170-lang\/AprovaTrilha\/releases\/latest/);
  assert.match(appUpdateManager, /AprovaTrilha-Android-v\$versionName\.apk/);
  assert.match(appUpdateManager, /EditalRadar-Android-v\$versionName\.apk/);
  assert.match(appUpdateManager, /LEGACY_EDITALRADAR_RELEASE_ASSET_PREFIX/);
  assert.match(appUpdateManager, /versionName == "1\.3\.1801"/);
});

test("documentação usa a marca nova e mantém o nome do APK histórico", () => {
  assert.match(rootReadme, /^# AprovaTrilha/m);
  assert.match(rootReadme, /dagamavasco170-lang\/AprovaTrilha/);
  assert.match(rootReadme, /EditalRadar-Android-v1\.3\.1801\.apk/);
  assert.match(androidReadme, /^# AprovaTrilha Android/m);
  assert.match(androidReadme, /br\.com\.editalradar\.app/);
  assert.match(license, /^# LICENÇA PROPRIETÁRIA COM CÓDIGO-FONTE PÚBLICO — APROVATRILHA/m);
});
