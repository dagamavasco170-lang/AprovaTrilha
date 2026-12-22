import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

export function preserveLibcMetadata(baselineLockfile, generatedLockfile) {
  const baselinePackages = baselineLockfile?.packages;
  const generatedPackages = generatedLockfile?.packages;

  if (
    !baselinePackages ||
    typeof baselinePackages !== "object" ||
    !generatedPackages ||
    typeof generatedPackages !== "object"
  ) {
    throw new TypeError("Both lockfiles must contain a packages object.");
  }

  const restoredPackages = [];

  for (const [packagePath, baselinePackage] of Object.entries(
    baselinePackages,
  )) {
    const libc = baselinePackage?.libc;

    if (libc === undefined) continue;
    if (
      !Array.isArray(libc) ||
      libc.length === 0 ||
      !libc.every((value) => typeof value === "string" && value.length > 0)
    ) {
      throw new TypeError(
        `Invalid libc metadata in baseline entry: ${packagePath}`,
      );
    }

    const generatedPackage = generatedPackages[packagePath];
    if (!generatedPackage || typeof generatedPackage !== "object") continue;

    generatedPackage.libc = [...libc];
    restoredPackages.push(packagePath);
  }

  return restoredPackages;
}

async function main() {
  const [baselinePath] = process.argv.slice(2);
  if (!baselinePath) {
    const usage = [
      "Usage: node scripts/preserve-npm-lockfile-platform-metadata.mjs",
      "<baseline-lockfile>",
    ].join(" ");
    throw new Error(usage);
  }

  const baseline = JSON.parse(await readFile(baselinePath, "utf8"));
  const generated = JSON.parse(await readFile("package-lock.json", "utf8"));
  const restored = preserveLibcMetadata(baseline, generated);

  await writeFile(
    "package-lock.json",
    `${JSON.stringify(generated, null, 2)}\n`,
    "utf8",
  );

  const entryLabel = restored.length === 1 ? "entry" : "entries";
  console.log(
    `Restored libc metadata for ${restored.length} existing package`,
    `${entryLabel}.`,
  );
}

if (
  process.argv[1] &&
  pathToFileURL(resolve(process.argv[1])).href === import.meta.url
) {
  await main();
}
