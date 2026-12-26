import { readdir, readFile, appendFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const API = "https://api.supabase.com/v1/projects";
const TIMEOUT_MS = 30_000;

export function normalizeRemoteFilePath(value, slug) {
  if (typeof value !== "string" || !value.trim()) return null;
  let path = value.replaceAll("\\", "/").replace(/^\/+/, "");
  // A Management API pode prefixar os caminhos do bundle com "source/".
  // Esse prefixo representa a raiz do pacote, não uma pasta do repositório.
  if (path.startsWith("source/")) path = path.slice("source/".length);
  let mapped = null;
  if (path.startsWith("supabase/functions/")) mapped = path;
  else if (path.startsWith("functions/")) mapped = `supabase/${path}`;
  else if (path.startsWith("src/")) mapped = path;
  else if (path.startsWith(`${slug}/`)) mapped = `supabase/functions/${path}`;
  else if (path === "index.ts") mapped = `supabase/functions/${slug}/index.ts`;
  if (!mapped || mapped.split("/").includes("..")) return null;
  return mapped;
}

async function getJson(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok)
    throw new Error(
      `Supabase Management API respondeu HTTP ${response.status}.`,
    );
  return response.json();
}

function findBytes(payload, needle, fromIndex = 0) {
  outer: for (
    let index = fromIndex;
    index <= payload.length - needle.length;
    index += 1
  ) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (payload[index + offset] !== needle[offset]) continue outer;
    }
    return index;
  }
  return -1;
}

function findNextMultipartBoundary(payload, boundaryPrefix, fromIndex = 0) {
  let offset = fromIndex;
  while (offset < payload.length) {
    const index = findBytes(payload, boundaryPrefix, offset);
    if (index < 0) return -1;
    const suffixIndex = index + boundaryPrefix.length;
    const closing =
      payload[suffixIndex] === 45 && payload[suffixIndex + 1] === 45;
    const nextPart =
      payload[suffixIndex] === 13 && payload[suffixIndex + 1] === 10;
    if (closing || nextPart) return index;
    offset = index + 1;
  }
  return -1;
}

function parsePartHeaders(rawHeaders) {
  const headers = {};
  for (const line of rawHeaders.split("\r\n")) {
    const separator = line.indexOf(":");
    if (separator < 0) continue;
    headers[line.slice(0, separator).trim().toLowerCase()] = line
      .slice(separator + 1)
      .trim();
  }
  return headers;
}

function readDispositionValue(value, parameter) {
  const escaped = parameter.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");
  const quoted = value.match(
    new RegExp("(?:^|;)\\s*" + escaped + '="((?:[^"\\\\]|\\\\.)*)"', "i"),
  );
  if (quoted) return quoted[1].replaceAll('\\"', '"');
  const token = value.match(
    new RegExp("(?:^|;)\\s*" + escaped + "=([^;]*)", "i"),
  );
  const result = token?.[1]?.trim() ?? "";
  return result && !result.startsWith('"') && !/\s/.test(result) ? result : "";
}

function readPartPath(headers) {
  if (headers["supabase-path"]) return headers["supabase-path"];
  const disposition = headers["content-disposition"] ?? "";
  const encoded = readDispositionValue(disposition, "filename*");
  if (encoded) {
    const separator = encoded.indexOf("''");
    if (separator >= 0) {
      try {
        return decodeURIComponent(encoded.slice(separator + 2));
      } catch {
        return "";
      }
    }
  }
  return readDispositionValue(disposition, "filename");
}

function decodeMultipartFiles(payload, boundary) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const delimiter = encoder.encode("--" + boundary);
  const headerSeparator = encoder.encode("\r\n\r\n");
  const nextPartPrefix = encoder.encode("\r\n--" + boundary);
  const files = [];
  let index = findBytes(payload, delimiter);

  if (index < 0) throw new Error("multipart sem boundary inicial.");

  while (index >= 0) {
    let partStart = index + delimiter.length;
    if (payload[partStart] === 45 && payload[partStart + 1] === 45) break;
    if (payload[partStart] === 13 && payload[partStart + 1] === 10)
      partStart += 2;

    const headerEnd = findBytes(payload, headerSeparator, partStart);
    if (headerEnd < 0)
      throw new Error("parte multipart sem separador de cabeçalhos.");
    const bodyStart = headerEnd + headerSeparator.length;
    const next = findNextMultipartBoundary(payload, nextPartPrefix, bodyStart);
    if (next < 0) throw new Error("multipart sem boundary de encerramento.");

    const headers = parsePartHeaders(
      decoder.decode(payload.slice(partStart, headerEnd)),
    );
    const filePath = readPartPath(headers);
    if (filePath) {
      files.push({
        path: filePath,
        content: decoder.decode(payload.slice(bodyStart, next)),
      });
    }

    index = next + 2;
  }
  return files;
}

async function getFunctionFiles(fetchImpl, url, token) {
  const response = await fetchImpl(url, {
    headers: {
      Authorization: "Bearer " + token,
      Accept: "multipart/form-data",
    },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(
      "Não foi possível ler o código implantado (HTTP " +
        response.status +
        ").",
    );
  }

  const contentType = response.headers.get("content-type") || "";
  const mediaType = contentType.split(";", 1)[0].trim().toLowerCase();
  const boundary = contentType.match(/boundary="?([^";]+)"?/i)?.[1];
  if (!mediaType.startsWith("multipart/") || !boundary) {
    throw new Error(
      "Resposta de código inesperada: a API não retornou multipart com boundary.",
    );
  }

  const payload = new Uint8Array(await response.arrayBuffer());
  return decodeMultipartFiles(payload, boundary);
}

async function listLocalFunctions(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const slugs = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "_shared") continue;
    try {
      await readFile(resolve(root, entry.name, "index.ts"), "utf8");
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
  if (!projectRef)
    throw new Error("SUPABASE_PROJECT_REF não está configurado.");
  const local = await listLocalFunctions(
    resolve(repoRoot, "supabase/functions"),
  );
  const base = `${API}/${encodeURIComponent(projectRef)}/functions`;
  const payload = await getJson(fetchImpl, base, token);
  const inventory = Array.isArray(payload) ? payload : payload?.functions;
  if (!Array.isArray(inventory))
    throw new Error("Inventário remoto de Edge Functions inesperado.");

  const remote = new Map(
    inventory
      .filter((fn) => typeof fn?.slug === "string")
      .map((fn) => [fn.slug, fn]),
  );
  const issues = [];
  for (const slug of local) {
    if (!remote.has(slug))
      issues.push({ slug, reason: "não implantada no Supabase" });
  }
  for (const slug of remote.keys()) {
    if (!local.includes(slug))
      issues.push({ slug, reason: "implantada, mas ausente do repositório" });
  }

  const checked = [];
  for (const [slug, metadata] of remote) {
    if (!local.includes(slug)) continue;
    const files = await getFunctionFiles(
      fetchImpl,
      `${base}/${encodeURIComponent(slug)}/body`,
      token,
    );
    if (!files.length)
      throw new Error(`A API não retornou arquivos para ${slug}.`);
    const mismatches = [];
    for (const file of files) {
      const path = normalizeRemoteFilePath(file.path, slug);
      if (!path) {
        mismatches.push(`${file.path} (caminho não reconhecido)`);
        continue;
      }
      const absolute = resolve(repoRoot, path);
      const rel = relative(repoRoot, absolute);
      if (rel === ".." || rel.startsWith(`..${sep}`)) {
        mismatches.push(`${file.path} (fora do repositório)`);
        continue;
      }
      let localContent;
      try {
        localContent = await readFile(absolute, "utf8");
      } catch (error) {
        if (error?.code === "ENOENT") {
          mismatches.push(`${path} (ausente na main)`);
          continue;
        }
        throw error;
      }
      if (localContent !== file.content) mismatches.push(path);
    }
    if (mismatches.length) {
      issues.push({
        slug,
        version: metadata.version,
        reason: "código implantado diferente do repositório",
        files: [...new Set(mismatches)].sort(),
      });
    } else {
      checked.push({ slug, version: metadata.version ?? "desconhecida" });
    }
  }
  return {
    projectRef,
    localCount: local.length,
    remoteCount: remote.size,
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
    `Funções locais: ${result.localCount} · implantadas: ${result.remoteCount} · sincronizadas: ${result.checked.length}`,
    "",
  ];
  if (result.issues.length) {
    lines.push("### Divergências detectadas");
    for (const issue of result.issues) {
      lines.push(
        `- **${issue.slug}**: ${issue.reason}${issue.version ? ` (versão ${issue.version})` : ""}`,
      );
      for (const file of issue.files ?? []) lines.push(`  - \`${file}\``);
    }
  } else {
    lines.push(
      "Todas as Edge Functions implantadas correspondem aos arquivos versionados.",
    );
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
  if (process.env.GITHUB_STEP_SUMMARY)
    await appendFile(process.env.GITHUB_STEP_SUMMARY, `${report}\n`);
  if (!result.synchronized) process.exitCode = 1;
}

const entry = process.argv[1]
  ? pathToFileURL(resolve(process.argv[1])).href
  : null;
if (entry && import.meta.url === entry) {
  main().catch((error) => {
    process.stderr.write(
      `Falha na auditoria de Edge Functions: ${error.message}\n`,
    );
    process.exitCode = 1;
  });
}
