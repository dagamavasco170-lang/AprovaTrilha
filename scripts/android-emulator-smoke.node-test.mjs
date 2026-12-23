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
  assert.match(result.stdout, /exceção fatal no processo do AprovaTrilha/);
  assert.match(result.stdout, /FATAL EXCEPTION: main/);
});

test("reprova quando o processo do app encerra antes da verificação", async () => {
  const result = await runHealthCheck({ appPid: "" });

  assert.equal(result.status, 1);
  assert.match(result.stdout, /encerrou antes da verificação final/);
  assert.equal(result.adbArgs, "");
});

test(
  "aceita o slug atual e o slug legado ao baixar a versão Android anterior",
  () => {
    assert.ok(smokeScript.includes("expected_prefixes = ("));
    assert.ok(
      smokeScript.includes(
        "https://github.com/dagamavasco170-lang/AprovaTrilha/releases/download/",
      ),
    );
    assert.ok(
      smokeScript.includes(
        "https://github.com/dagamavasco170-lang/editalradar/releases/download/",
      ),
    );
    assert.ok(
      smokeScript.includes("AprovaTrilha-Android-v${APP_VERSION}.apk"),
    );
  },
);
