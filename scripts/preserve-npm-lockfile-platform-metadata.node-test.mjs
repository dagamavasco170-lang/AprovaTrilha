import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  preserveLibcMetadata,
} from "./preserve-npm-lockfile-platform-metadata.mjs";

const [lockfileWorkflow, autofixWorkflow, currentLockfileSource] =
  await Promise.all([
    readFile(
      new URL("../.github/workflows/dependency-lock.yml", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../.github/workflows/dependency-autofix.yml", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../package-lock.json", import.meta.url), "utf8"),
  ]);

test(
  "restores glibc and musl metadata after npm regenerates the same packages",
  () => {
    const baseline = {
      packages: {
        "node_modules/@rolldown/binding-linux-arm64-gnu": {
          version: "1.5.1",
          libc: ["glibc"],
        },
        "node_modules/@rolldown/binding-linux-arm64-musl": {
          version: "1.5.1",
          libc: ["musl"],
        },
      },
    };
    const generated = {
      packages: {
        "node_modules/@rolldown/binding-linux-arm64-gnu": {
          version: "1.5.1",
          os: ["linux"],
          cpu: ["arm64"],
        },
        "node_modules/@rolldown/binding-linux-arm64-musl": {
          version: "1.5.1",
          os: ["linux"],
          cpu: ["arm64"],
        },
      },
    };

    const restored = preserveLibcMetadata(baseline, generated);

    assert.deepEqual(restored, [
      "node_modules/@rolldown/binding-linux-arm64-gnu",
      "node_modules/@rolldown/binding-linux-arm64-musl",
    ]);
    assert.deepEqual(
      generated.packages["node_modules/@rolldown/binding-linux-arm64-gnu"]
        .libc,
      ["glibc"],
    );
    assert.deepEqual(
      generated.packages["node_modules/@rolldown/binding-linux-arm64-musl"]
        .libc,
      ["musl"],
    );
    assert.deepEqual(
      generated.packages["node_modules/@rolldown/binding-linux-arm64-gnu"].cpu,
      ["arm64"],
    );
  },
);

test(
  "does not recreate removed packages or invent metadata for new packages",
  () => {
    const baseline = {
      packages: {
        "node_modules/removed-native-package": {
          libc: ["musl"],
        },
        "node_modules/existing-native-package": {
          libc: ["glibc"],
        },
      },
    };
    const generated = {
      packages: {
        "node_modules/existing-native-package": {},
        "node_modules/new-native-package": {},
      },
    };

    const restored = preserveLibcMetadata(baseline, generated);

    assert.deepEqual(restored, ["node_modules/existing-native-package"]);
    assert.equal(
      generated.packages["node_modules/removed-native-package"],
      undefined,
    );
    assert.equal(
      generated.packages["node_modules/new-native-package"].libc,
      undefined,
    );
    assert.deepEqual(
      generated.packages["node_modules/existing-native-package"].libc,
      ["glibc"],
    );
  },
);

test(
  "rejects lockfiles without a packages map and malformed libc metadata",
  () => {
    assert.throws(
      () => preserveLibcMetadata({}, { packages: {} }),
      /packages object/,
    );
    assert.throws(
      () =>
        preserveLibcMetadata(
          { packages: { "node_modules/native": { libc: "glibc" } } },
          { packages: { "node_modules/native": {} } },
        ),
      /Invalid libc metadata/,
    );
  },
);

test(
  "the committed lockfile retains all six Linux Rolldown libc selectors",
  () => {
    const lockfile = JSON.parse(currentLockfileSource);
    const bindings = Object.entries(lockfile.packages).filter(
      ([packagePath]) =>
        packagePath.startsWith("node_modules/@rolldown/binding-linux-"),
    );

    assert.equal(bindings.length, 6);
    for (const [packagePath, entry] of bindings) {
      const expected = packagePath.endsWith("-musl") ? ["musl"] : ["glibc"];
      assert.deepEqual(entry.libc, expected, packagePath);
    }
  },
);

test(
  "both dependency workflows snapshot and restore platform metadata",
  () => {
    const workflows = [
      {
        name: "dependency-lock",
        source: lockfileWorkflow,
        mutation: "npm install --package-lock-only",
      },
      {
        name: "dependency-autofix",
        source: autofixWorkflow,
        mutation: "npm audit fix --package-lock-only",
      },
    ];

    for (const workflow of workflows) {
      const snapshotIndex = workflow.source.indexOf(
        'cp package-lock.json "$RUNNER_TEMP/package-lock.before.json"',
      );
      const mutationIndex = workflow.source.indexOf(workflow.mutation);
      const restoreIndex = workflow.source.indexOf(
        "node scripts/preserve-npm-lockfile-platform-metadata.mjs",
      );
      const baselineArgumentIndex = workflow.source.indexOf(
        '"$RUNNER_TEMP/package-lock.before.json"',
        restoreIndex,
      );
      const baselinePathReferences = workflow.source.match(
        /"\\$RUNNER_TEMP\\/package-lock\\.before\\.json"/g,
      ) || [];
      const ciIndex = workflow.source.lastIndexOf(
        "npm ci --no-audit --no-fund",
      );
      const monitorIndex = workflow.source.indexOf("npm run test:monitor");
      const buildIndex = workflow.source.indexOf("npm run build");

      assert.ok(
        snapshotIndex >= 0,
        `${workflow.name} snapshots the baseline`,
      );
      assert.ok(
        mutationIndex > snapshotIndex,
        `${workflow.name} mutates after snapshot`,
      );
      assert.ok(
        restoreIndex > mutationIndex,
        `${workflow.name} restores after npm`,
      );
      assert.ok(
        baselineArgumentIndex > restoreIndex,
        `${workflow.name} passes the baseline path`,
      );
      assert.equal(
        baselinePathReferences.length,
        2,
        `${workflow.name} uses the baseline path only for snapshot and restore`,
      );
      assert.ok(
        ciIndex > baselineArgumentIndex,
        `${workflow.name} validates after restoration`,
      );
      assert.ok(
        monitorIndex > ciIndex,
        `${workflow.name} runs regression tests`,
      );
      assert.ok(
        buildIndex > monitorIndex,
        `${workflow.name} builds after tests`,
      );
    }
  },
);
