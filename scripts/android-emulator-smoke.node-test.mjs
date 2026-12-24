import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const smokeScript = await readFile(
  new URL("./android-emulator-smoke.sh", import.meta.url),
  "utf8",
);
const healthCheck = smokeScript.match(
  /^verify_app_process_health\(\) \{\n[\s\S]*?^\}/m,
)?.[0];

assert.ok(
  healthCheck,
  "O smoke Android deve expor a verificação isolada do processo do app.",
);

const fakeAdb = [
  "#!/usr/bin/env bash",
  "set -euo pipefail",
  'if [[ "$1" == "shell" && "$2" == "pidof" ]]; then',
  "  printf '%s\\n' \"${FAKE_APP_PID-4242}\"",
  "  exit 0",
  "fi",
  'if [[ "$1" == "logcat" ]]; then',
  '  printf \'%s\\n\' "$*" >> "$ADB_ARGS_LOG"',
  '  if [[ " $* " == *" --pid=${FAKE_APP_PID-4242} "* ]]; then',
  '    cat "$FAKE_APP_LOG"',
  "  else",
  '    cat "$FAKE_SYSTEM_LOG"',
  "  fi",
  "  exit 0",
  "fi",
  "exit 90",
].join("\n");

async function runHealthCheck({
  appPid = "4242",
  appLog = "",
  systemLog = "",
} = {}) {
  const directory = await mkdtemp(join(tmpdir(), "editalradar-android-smoke-"));
  const adbPath = join(directory, "adb");
  const appLogPath = join(directory, "app-logcat.txt");
  const systemLogPath = join(directory, "system-logcat.txt");
  const adbArgsPath = join(directory, "adb-args.txt");

  try {
    await writeFile(adbPath, fakeAdb, "utf8");
    await chmod(adbPath, 0o755);
    await writeFile(appLogPath, appLog, "utf8");
    await writeFile(systemLogPath, systemLog, "utf8");
    await writeFile(adbArgsPath, "", "utf8");

    const harness = [
      "set -euo pipefail",
      'APP_ID="br.com.editalradar.app"',
      healthCheck,
      "verify_app_process_health",
    ].join("\n");
    const result = spawnSync("bash", ["-c", harness], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${directory}:${process.env.PATH ?? ""}`,
        FAKE_APP_PID: appPid,
        FAKE_APP_LOG: appLogPath,
        FAKE_SYSTEM_LOG: systemLogPath,
        ADB_ARGS_LOG: adbArgsPath,
      },
    });

    return {
      ...result,
      adbArgs: await readFile(adbArgsPath, "utf8"),
    };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

const releaseMetadataScript = smokeScript.match(
  /python3 - "\$APP_VERSION" "\$RELEASES_FILE" "\$GITHUB_REPOSITORY" >"\$PREVIOUS_INFO_FILE" <<'PY'\\n([\\s\\S]*?)\\nPY/,
  /python3 - "\$APP_VERSION" "\$RELEASES_FILE" "\$GITHUB_REPOSITORY" >"\$PREVIOUS_INFO_FILE" <<'PY'\n([\s\S]*?)\nPY/,

assert.ok(
  releaseMetadataScript,
  "O smoke Android deve validar metadados de releases com um bloco Python testável.",
);

async function validatePreviousReleaseAssetUrls(
  repositorySlug,
  apkUrlOverride,
) {
  const directory = await mkdtemp(
    join(tmpdir(), "editalradar-release-assets-"),
  );
  const releasesPath = join(directory, "releases.json");
  const tag = "android-v1.3.2258";
  const apkName = "EditalRadar-Android-v1.3.2258.apk";
  const checksumName = "SHA256SUMS.txt";
  const baseUrl = `https://github.com/dagamavasco170-lang/${repositorySlug}/releases/download/${tag}`;
  const release = {
    tag_name: tag,
    draft: false,
    prerelease: false,
    assets: [
      {
        name: apkName,
        state: "uploaded",
        browser_download_url: apkUrlOverride ?? `${baseUrl}/${apkName}`,
      },
      {
        name: checksumName,
        state: "uploaded",
        browser_download_url: `${baseUrl}/${checksumName}`,
      },
    ],
  };

  try {
    await writeFile(releasesPath, JSON.stringify([release]), "utf8");
    return spawnSync(
      "python3",
      ["-", "1.3.2260", releasesPath, "dagamavasco170-lang/editalradar"],
      { encoding: "utf8", input: releaseMetadataScript },
    );
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

test("aceita assets de releases nos slugs atual, histórico e definitivo do mesmo repositório", async () => {
  for (const slug of ["editalradar", "AprovaTrilha", "CerneConcursos"]) {
    const result = await validatePreviousReleaseAssetUrls(slug);
    assert.equal(
      result.status,
      0,
      `Slug ${slug}: ${result.stderr || result.stdout}`,
    );
    assert.match(result.stdout, /android-v1.3.2258/);
  }
});

test("rejeita assets fora do GitHub oficial, de outro proprietário ou com caminho adulterado", async () => {
  const invalidAssetPath =
    "/dagamavasco170-lang/editalradar/releases/download/android-v1.3.2258/";
  const invalidUrls = [
    `https://github.com.evil.example${invalidAssetPath}EditalRadar-Android-v1.3.2258.apk`,
    `https://github.com/attacker${invalidAssetPath}EditalRadar-Android-v1.3.2258.apk`,
    `https://github.com${invalidAssetPath}other.apk?redirect=1`,
  ];

  for (const url of invalidUrls) {
    const result = await validatePreviousReleaseAssetUrls("editalradar", url);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /URLs de download fora do repositório oficial/);
  }
});

test("ignora FATAL EXCEPTION isolada de UiAutomation fora do PID do app", async () => {
  const result = await runHealthCheck({
    systemLog:
      "FATAL EXCEPTION: UiAutomation\\njava.io.IOException: Bad file descriptor\\n",
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.adbArgs, /--pid=4242/);
});

test("reprova quando o log do próprio processo do app contém FATAL EXCEPTION", async () => {
  const result = await runHealthCheck({
    appLog:
      "FATAL EXCEPTION: main\\njava.lang.IllegalStateException: app crash\\n",
  });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /exceção fatal no processo do Cerne Concursos/);
  assert.match(result.stdout, /FATAL EXCEPTION: main/);
});

test("reprova quando o processo do app encerra antes da verificação", async () => {
  const result = await runHealthCheck({ appPid: "" });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /encerrou antes da verificação final/);
  assert.equal(result.adbArgs, "");
});
