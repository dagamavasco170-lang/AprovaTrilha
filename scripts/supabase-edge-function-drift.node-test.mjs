import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  auditSupabaseEdgeFunctionDrift,
  formatAuditReport,
  normalizeRemoteFilePath,
} from "./supabase-edge-function-drift.mjs";

function makeResponse(body, contentType = "application/json") {
  return new Response(body, {
    status: 200,
    headers: { "content-type": contentType },
  });
}

function multipartResponse(files) {
  const boundary = "edge-drift-test-boundary";
  const body = [
    ...files.map(
      (file) =>
        `--${boundary}\r\n` +
        `Content-Disposition: form-data; name="file"; filename="${file.filename ?? file.path}"\r\n` +
        `Supabase-Path: ${file.path}\r\n` +
        "Content-Type: text/plain; charset=utf-8\r\n\r\n" +
        file.content +
        "\r\n",
    ),
    `--${boundary}--\r\n`,
  ].join("");
  return new Response(body, {
    status: 200,
    headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
  });
}

test("normaliza caminhos do Management API para os arquivos versionados", () => {
  assert.equal(
    normalizeRemoteFilePath(
      "functions/radar-ai-tutor/index.ts",
      "radar-ai-tutor",
    ),
    "supabase/functions/radar-ai-tutor/index.ts",
  );
  assert.equal(
    normalizeRemoteFilePath("radar-ai-tutor/validation.js", "radar-ai-tutor"),
    "supabase/functions/radar-ai-tutor/validation.js",
  );

  assert.equal(
    normalizeRemoteFilePath(
      "source/radar-ai-tutor/validation.js",
      "radar-ai-tutor",
    ),
    "supabase/functions/radar-ai-tutor/validation.js",
  );
  assert.equal(
    normalizeRemoteFilePath(
      "source/supabase/functions/radar-ai-tutor/index.ts",
      "radar-ai-tutor",
    ),
    "supabase/functions/radar-ai-tutor/index.ts",
  );
  assert.equal(
    normalizeRemoteFilePath(
      "source/src/radar-ai/official-question-context.js",
      "radar-ai-tutor",
    ),
    "src/radar-ai/official-question-context.js",
  );
  assert.equal(
    normalizeRemoteFilePath(
      "source/supabase/functions/_shared/private-question-explanation.ts",
      "study-question-explanation",
    ),
    "supabase/functions/_shared/private-question-explanation.ts",
  );
  assert.equal(
    normalizeRemoteFilePath(
      "supabase/functions/_shared/request-body.ts",
      "question-factory",
    ),
    "supabase/functions/_shared/request-body.ts",
  );
  assert.equal(
    normalizeRemoteFilePath(
      "src/radar-ai/official-question-context.js",
      "radar-ai-tutor",
    ),
    "src/radar-ai/official-question-context.js",
  );
  assert.equal(
    normalizeRemoteFilePath("../../outside.ts", "radar-ai-tutor"),
    null,
  );
});

test("aprova funções cujo inventário e conteúdo implantado correspondem à main", async () => {
  const root = await mkdtemp(join(tmpdir(), "edge-drift-pass-"));
  try {
    await mkdir(join(root, "supabase/functions/demo"), { recursive: true });
    await writeFile(
      join(root, "supabase/functions/demo/index.ts"),
      "export const value = 1;\n",
    );

    const fetchImpl = async (url, options) => {
      if (url.endsWith("/functions")) {
        return makeResponse(JSON.stringify([{ slug: "demo", version: 4 }]));
      }
      if (url.endsWith("/functions/demo/body")) {
        assert.equal(options.headers.Accept, "multipart/form-data");
        return multipartResponse([
          {
            path: "demo/index.ts",
            filename: "ignored-by-supabase-path.ts",
            content: "export const value = 1;\n",
          },
        ]);
      }
      throw new Error(`URL inesperada: ${url}`);
    };

    const result = await auditSupabaseEdgeFunctionDrift({
      token: "read-only-token",
      projectRef: "project-ref",
      repoRoot: root,
      fetchImpl,
    });
    assert.equal(result.synchronized, true);
    assert.deepEqual(result.checked, [{ slug: "demo", version: 4 }]);
    assert.deepEqual(result.issues, []);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("detecta divergência de conteúdo mesmo quando os nomes das funções coincidem", async () => {
  const root = await mkdtemp(join(tmpdir(), "edge-drift-mismatch-"));
  try {
    await mkdir(join(root, "supabase/functions/demo"), { recursive: true });
    await writeFile(
      join(root, "supabase/functions/demo/index.ts"),
      "export const value = 2;\n",
    );

    const fetchImpl = async (url) => {
      if (url.endsWith("/functions")) {
        return makeResponse(JSON.stringify([{ slug: "demo", version: 5 }]));
      }
      if (url.endsWith("/functions/demo/body")) {
        return multipartResponse([
          { path: "demo/index.ts", content: "export const value = 1;\n" },
        ]);
      }
      throw new Error(`URL inesperada: ${url}`);
    };

    const result = await auditSupabaseEdgeFunctionDrift({
      token: "read-only-token",
      projectRef: "project-ref",
      repoRoot: root,
      fetchImpl,
    });
    assert.equal(result.synchronized, false);
    assert.deepEqual(result.issues, [
      {
        slug: "demo",
        version: 5,
        reason: "código implantado diferente do repositório",
        files: ["supabase/functions/demo/index.ts"],
      },
    ]);
    assert.match(formatAuditReport(result), /Divergências detectadas/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("detecta funções extras ou ausentes no Supabase e caminhos remotos desconhecidos", async () => {
  const root = await mkdtemp(join(tmpdir(), "edge-drift-inventory-"));
  try {
    await mkdir(join(root, "supabase/functions/local-only"), {
      recursive: true,
    });
    await writeFile(
      join(root, "supabase/functions/local-only/index.ts"),
      "export {};\n",
    );
    await mkdir(join(root, "supabase/functions/remote-only"), {
      recursive: true,
    });
    await writeFile(
      join(root, "supabase/functions/remote-only/index.ts"),
      "export {};\n",
    );

    const fetchImpl = async (url) => {
      if (url.endsWith("/functions")) {
        return makeResponse(
          JSON.stringify([
            { slug: "remote-only", version: 2 },
            { slug: "untracked-remote", version: 3 },
          ]),
        );
      }
      if (url.endsWith("/functions/remote-only/body")) {
        return multipartResponse([
          { path: "unknown-layout/file.ts", content: "export {};\n" },
        ]);
      }
      throw new Error(`URL inesperada: ${url}`);
    };

    const result = await auditSupabaseEdgeFunctionDrift({
      token: "read-only-token",
      projectRef: "project-ref",
      repoRoot: root,
      fetchImpl,
    });
    assert.equal(result.synchronized, false);
    assert.ok(result.issues.some((issue) => issue.slug === "local-only"));
    assert.ok(result.issues.some((issue) => issue.slug === "untracked-remote"));
    assert.ok(
      result.issues.some(
        (issue) =>
          issue.slug === "remote-only" &&
          issue.files?.some((file) => file.includes("caminho não reconhecido")),
      ),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("falha de forma fechada quando credenciais ou resposta da API estão ausentes", async () => {
  await assert.rejects(
    auditSupabaseEdgeFunctionDrift({ token: "", projectRef: "project-ref" }),
    /SUPABASE_ACCESS_TOKEN/,
  );
  await assert.rejects(
    auditSupabaseEdgeFunctionDrift({ token: "token", projectRef: "" }),
    /SUPABASE_PROJECT_REF/,
  );
});

test("falha de forma fechada quando a API retorna ESZip/JSON em vez de multipart", async () => {
  const root = await mkdtemp(join(tmpdir(), "edge-drift-unexpected-body-"));
  try {
    await mkdir(join(root, "supabase/functions/demo"), { recursive: true });
    await writeFile(
      join(root, "supabase/functions/demo/index.ts"),
      "export {};\\n",
    );

    const fetchImpl = async (url, options) => {
      if (url.endsWith("/functions")) {
        return makeResponse(JSON.stringify([{ slug: "demo", version: 6 }]));
      }
      if (url.endsWith("/functions/demo/body")) {
        assert.equal(options.headers.Accept, "multipart/form-data");
        return makeResponse(JSON.stringify({ bundle: "not-source-files" }));
      }
      throw new Error(`URL inesperada: ${url}`);
    };

    await assert.rejects(
      auditSupabaseEdgeFunctionDrift({
        token: "read-only-token",
        projectRef: "project-ref",
        repoRoot: root,
        fetchImpl,
      }),
      /multipart/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
