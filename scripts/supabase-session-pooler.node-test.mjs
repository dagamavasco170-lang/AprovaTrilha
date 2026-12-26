import test from "node:test";
import assert from "node:assert/strict";
import { buildSupabaseSessionPoolerUrl } from "./supabase-session-pooler.mjs";

const projectRef = "xrdtqbatynoofkjtjgeq";
const sampleConfig = [
  {
    database_type: "READ_REPLICA",
    db_host: "aws-2-us-east-2.pooler.supabase.com",
    db_user: "postgres",
    db_name: "postgres",
  },
  {
    database_type: "PRIMARY",
    db_host: "aws-1-us-east-2.pooler.supabase.com",
    db_port: 6543,
    db_user: "postgres",
    db_name: "postgres",
    pool_mode: "transaction",
  },
];

test("usa o host primário retornado pela API e força o modo session IPv4", () => {
  const connection = new URL(
    buildSupabaseSessionPoolerUrl(sampleConfig, {
      projectRef,
      password: "secret",
    }),
  );

  assert.equal(
    connection.hostname,
    "aws-1-us-east-2.pooler.supabase.com",
  );
  assert.equal(connection.port, "5432");
  assert.equal(connection.username, `postgres.${projectRef}`);
  assert.equal(connection.password, "secret");
  assert.equal(connection.pathname, "/postgres");
  assert.equal(connection.searchParams.get("sslmode"), "require");
});

test("preserva o usuário já qualificado pela referência do projeto", () => {
  const config = [
    {
      ...sampleConfig[1],
      db_user: `postgres.${projectRef}`,
    },
  ];
  const connection = new URL(
    buildSupabaseSessionPoolerUrl(config, {
      projectRef,
      password: "secret",
    }),
  );

  assert.equal(connection.username, `postgres.${projectRef}`);
});

test("codifica caracteres reservados da senha sem expô-los na URL", () => {
  const password = "A@b:c/d?e#f% g!'()*";
  const connection = new URL(
    buildSupabaseSessionPoolerUrl(sampleConfig, {
      projectRef,
      password,
    }),
  );

  assert.equal(decodeURIComponent(connection.password), password);
  assert.match(connection.href, /%40/);
  assert.match(connection.href, /%2F/);
  assert.match(connection.href, /%3F/);
  assert.match(connection.href, /%23/);
  assert.match(connection.href, /%25/);
  assert.match(connection.href, /%20/);
  assert.match(connection.href, /%21/);
  assert.match(connection.href, /%27/);
  assert.match(connection.href, /%28/);
  assert.match(connection.href, /%29/);
  assert.match(connection.href, /%2A/);
});

test("falha de forma fechada quando não existe exatamente um PRIMARY", () => {
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(
        sampleConfig.filter((entry) => entry.database_type !== "PRIMARY"),
        { projectRef, password: "secret" },
      ),
    /exatamente um pooler.*PRIMARY/,
  );
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(
        [sampleConfig[1], sampleConfig[1]],
        { projectRef, password: "secret" },
      ),
    /exatamente um pooler.*PRIMARY/,
  );
});

test("rejeita host direto ou host de pooler fora do domínio Supabase", () => {
  for (const host of [
    `db.${projectRef}.supabase.co`,
    "aws-1-us-east-2.pooler.supabase.com.attacker.example",
    "127.0.0.1",
  ]) {
    assert.throws(
      () =>
        buildSupabaseSessionPoolerUrl(
          [{ ...sampleConfig[1], db_host: host }],
          { projectRef, password: "secret" },
        ),
      /host compartilhado.*válido/,
    );
  }
});

test("rejeita usuário incompatível com a credencial de produção", () => {
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(
        [{ ...sampleConfig[1], db_user: "service_role" }],
        { projectRef, password: "secret" },
      ),
    /usuário postgres deste projeto/,
  );
});

test("rejeita referência, senha e nome de banco inválidos", () => {
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(sampleConfig, {
        projectRef: "invalid-ref",
        password: "secret",
      }),
    /SUPABASE_PROJECT_REF/,
  );
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(sampleConfig, {
        projectRef,
        password: "",
      }),
    /SUPABASE_DB_PASSWORD/,
  );
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(
        [{ ...sampleConfig[1], db_name: "postgres/other" }],
        { projectRef, password: "secret" },
      ),
    /nome de banco inválido/,
  );
});

test("rejeita resposta de API com formato inesperado", () => {
  assert.throws(
    () =>
      buildSupabaseSessionPoolerUrl(
        { database_type: "PRIMARY" },
        { projectRef, password: "secret" },
      ),
    /lista de poolers válida/,
  );
});
