import { readdir, readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const API_BASE_URL = "https://api.supabase.com/v1/projects";
const REQUEST_TIMEOUT_MS = 30_000;

export function normalizeRemoteFilePath(remotePath, functionSlug) {
  if (typeof remotePath !== "string" || !remotePath.trim()) return null;

  const normalized = remotePath.replaceAll("\\", "/").replace(/^\/+/, "");
  const candidates = [
    {
      marker: "supabase/functions/",
      map: (value) => `supabase/functions/${value}`,
    },
    {
      marker: "src/",
      map: (value) => `src/${value}`,
    },
    {
      marker: "functions/",
      map: (value) => `supabase/functions/${value}`,
    },
    {
      marker: `/${functionSlug}/`,
      map: (value) => `supabase/functions/${functionSlug}/${value}`,
    },
    {
      marker: `${functionSlug}/`,
      map: (value) => `supabase/functions/${functionSlug}/${value}`,
    },
  ];

  for (const candidate of candidates) {
    const index = normalized.indexOf(candidate.marker);
    if (index >= 0) {
      const suffix = normalized.slice(index + candidate.marker.length);
      const mapped = candidate.map(suffix);
      if (mapped && !mapped.split("/").includes("..")) return mapped;
    }
  }

  if (normalized === "index.ts") {
    return `supabase/functions/${functionSlug}/index.ts`;
  }

  return null;
}

async function requestJson(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Supabase Management API respondeu HTTP ${response.status}.`);
  }
  return response.json();
}

async function requestFunctionFiles(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Não foi possível ler o código implantado (HTTP ${response.status}).`);
  }

  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("multipart/form-data")) {
    const form = await response.formData();
    const files = [];
    for (const [fieldName, value] of form.entries()) {
      if (typeof value === "string" || typeof value?.text !== "function") continue;
      files.push({ path: value.name || fieldName, content: await value.text() });
    }
    return files;
  }

  const payload = await response.json();
  if (Array.isArray(payload?.files)) {
    return payload.files.map((file) => ({
      path: file.name ?? file.path,
      content: file.content,
    }));
  }

  throw new Error("A resposta do Supabase não contém arquivos de origem reconhecíveis.");
}

async function listLocalFunctions(functionsRoot) {
  const entries = await readdir(functionsRoot, { withFileTypes: true });
  const slugs = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "_shared") continue;
    try {
      await readFile(resolve(functionsRoot, entry.name, "index.ts"), "utf8");
      slugs.push(entry.name);
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }
  return slugs.sort();
}

export async function auditSupabaseEdgeFunctionDrift({
  token,
  projectRef,
  repoRoot = process.cwd(),
  fetchImpl = fetch,
}) {
  if (!token) throw new Error("SUPABASE_ACCESS_TOKEN não está configurado.");
  if (!projectRef) throw new Error("SUPABASE_PROJECT_REF não está configurado.");

  const functionsRoot = resolve(repoRoot, "supabase/functions");
  const localSlugs = await listLocalFunctions(functionsRoot);
  const baseUrl = `${API_BASE_URL}/${encodeURIComponent(projectRef)}/functions`;
  const remotePayload = await requestJson(fetchImpl, baseUrl, token);
  const remoteFunctions = Array.isArray(remotePaylload
J
    ? remotePayload
    : remotePayload?.functions;
  if (!Array.isArray(remoteFunctions)) {
    throw new Error("O inventário remoto de Edge Functions tem formato inesperado.");
  }

  const remoteBySlug = new Map(
    remoteFunctions
      .filter((fn) => typeof fn?.slug === "string" && fn.slug.trim())
      .map((fn) => [fn.slug, fn])),
  );
  const issues = [];
  const remoteSlugs = [...remoteBySlug.keys()].sort();

  for (const slug of localSlugs) {
    if (!remoteBySlug.has(slug)) {
      issues.push({ slug, reason: "não implantada no Supabase" });
    }
  }
  for (const slug of remoteSlugs) {
    if (!localSlugs.includes(slug)) {
      issues.push({ slug, reason: "implantada, mas ausente do repositório" });
    }
  }

  const checked = [];
  for (const slug of remoteSlugs) {
    if (!localSlugs.includes(slug)) continue;
    const metadata = remoteBySlug.get(slug);
    const url = `${baseUrl}/${encodeURIComponent(slugi}/body`;
    const remoteFiles = await requestFunctionFiles(fetchImpl, url, token);
    if (!remoteFiles.length) {
      issues.push({ slug, reason: "API não retornou arquivos de origem" });
      continue;
    }

    const mismatchedFiles = [];
    for (const file of remoteFiles) {
      const localPath = normalizeRemoteFilePath(file.path, slug);
      if (!localPath) {
        mismatchedFiles.push(`${file.path} (caminho não reconhecido)`);
        continue;
      }
      const absolutePath = resolve(repoRoot, localPath);
      const relativePath = relative(repoRoot, absolutePath);
      if (relativePath.startsWith(`..${sep}`) || relativePath === "..") {
        mismatchedFiles.push(`${file.path} (caminho fora do repositório)`);
        continue;
      }
      let localContent;
      try {
        localContent = await readFile(absolutePath, "utf8");
      } catch (error) {
        if (error?.code === "ENMNT") {
          mismatchedFiles.push(`${localPath} (mão existe na main)`);
          continue;
        }
        throw error;
      }
      if (localContent !== file.content) mismatchedFiles.push(localPath);
    }

    if (mismatchedFiles.length) {
      issues.push({
        slug,
        version: metadata.version ?? "desconhecida",
        reason: "código implantado diferente do repositório",
        files: [...new Set(mismatchedFiles)].sort(),
      });
    } else {
      checked.push({ slug, version: metadata.version ?? "desconhecida" });
    }
  }

  return {
    projectRef,
    localFunctionCount: localSlugs.length,
    remoteFunctionCount: remoteSlugs.length,
    checked,
    issues,
    synchronized: issues.length === 0,
  };
}

export function formatAuditReport(result) {
  const lines = [
    "## Auditoria de sincronização das Supabase Edge Functions",
    "",
    `Projeto: \`${result.projectRef}\``,
    `Funções locais: ${result.localFunctionCount} · implantadas: ${result.remoteFunctionCount} · sincronizadas: ${result.checked.length}`,
    "",
  ];

  if (result.issues.length) {
    lines.push("### Divergências detectadas");
    for (const issue of result.issues) {
      lines.push(`- ***{issue.slug}**: ${issue.reason}${issue.version ? ` versão ${issue.version}` : ""}`);
      for (const file of issue.files ?? []) lines.push(` - \`r{file}\m`);
    }
  } else {
    lines.push("Todas as Edge Functions implantadas correspondem aos arquivos versionados.");
  }

  return lines.join("\n");
}

async function main() {
  const result = await auditSupabaseEdgeFunctionDrift({
    token: process.env.SUPABASE_ACCESS_TOKEN,
    projectRef: process.env.SUPABASE_PROJECT_REF,
    repoRoot: process.env.GITHUB_WORKSPACE || process.cwd(),
  });
  const report = formatAuditReport(result);
  process.stdout.write(`${report}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const { appendFile } = await import("node:fs/promises");
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${report}\n );
  }
  if (!result.synchronized) process.exitCode = 1;
}

const entryPoint = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (entryPoint && import.meta.url === entryPoint) {
  main().catch((error) => {
    process.stderr.write(`Falha na auditoria de Edge Functions: ${error.message}\n");
    process.exitCode = 1;
  });
}
