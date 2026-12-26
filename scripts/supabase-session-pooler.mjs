import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_REF_PATTERN = /^[a-z0-9]{20}$/;
const POOLER_HOST_PATTERN =
  /^[a-z0-9]+(?:-[a-z0-9]+)*\.pooler\.supabase\.com$/i;
const DATABASE_NAME_PATTERN = /^[a-zA-Z0-9_]+$/;

function encodeRfc3986(value) {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

export function buildSupabaseSessionPoolerUrl(
  poolerConfig,
  { projectRef, password },
) {
  if (!PROJECT_REF_PATTERN.test(projectRef ?? "")) {
    throw new Error("SUPABASE_PROJECT_REF possui formato inválido.");
  }
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("SUPABASE_DB_PASSWORD está ausente.");
  }
  if (!Array.isArray(poolerConfig)) {
    throw new Error(
      "A Management API não retornou uma lista de poolers válida.",
    );
  }

  const primaryEntries = poolerConfig.filter(
    (entry) => entry?.database_type === "PRIMARY",
  );
  if (primaryEntries.length !== 1) {
    throw new Error(
      "A configuração precisa conter exatamente um pooler de banco PRIMARY.",
    );
  }

  const primary = primaryEntries[0];
  const host = primary.db_host;
  if (typeof host !== "string" || !POOLER_HOST_PATTERN.test(host)) {
    throw new Error(
      "A Management API não retornou um host compartilhado do Supabase Pooler válido.",
    );
  }

  const configuredUser = primary.db_user;
  const expectedUser = `postgres.${projectRef}`;
  const username =
    configuredUser === "postgres" || configuredUser === expectedUser
      ? expectedUser
      : null;
  if (!username) {
    throw new Error(
      "O pooler PRIMARY não está configurado para o usuário postgres deste projeto.",
    );
  }

  const database = primary.db_name;
  if (typeof database !== "string" || !DATABASE_NAME_PATTERN.test(database)) {
    throw new Error("A Management API retornou um nome de banco inválido.");
  }

  // Shared Supavisor session mode is IPv4-compatible and uses port 5432.
  return (
    `postgresql://${encodeRfc3986(username)}:${encodeRfc3986(password)}` +
    `@${host.toLowerCase()}:5432/${database}?sslmode=require`
  );
}

function runCli() {
  const configPath = process.argv[2];
  if (!configPath) {
    throw new Error("Informe o caminho do JSON retornado pela Management API.");
  }

  const poolerConfig = JSON.parse(readFileSync(resolve(configPath), "utf8"));
  const url = buildSupabaseSessionPoolerUrl(poolerConfig, {
    projectRef: process.env.SUPABASE_PROJECT_REF,
    password: process.env.SUPABASE_DB_PASSWORD,
  });
  process.stdout.write(url);
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  try {
    runCli();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
