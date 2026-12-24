import test from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";

const migrations = await readdir(
  new URL("../supabase/migrations/", import.meta.url),
);

test("local migration identities match the versions already applied in production", () => {
  const appliedMigrations = [
    {
      version: "20261224011251",
      name: "index_official_question_approval_audit_foreign_keys",
      supersededVersion: "20261222154300",
    },
    {
      version: "20261224011302",
      name: "optimize_study_questions_import_rls_initplan",
      supersededVersion: "20261222160100",
    },
  ];

  for (const migration of appliedMigrations) {
    assert.ok(
      migrations.includes(`${migration.version}_${migration.name}.sql`),
      `migration ${migration.version} must match the production history`,
    );
    assert.ok(
      !migrations.some((filename) =>
        filename.startsWith(`${migration.supersededVersion}_`),
      ),
      `superseded migration ${migration.supersededVersion} must not remain locally`,
    );
  }
});
