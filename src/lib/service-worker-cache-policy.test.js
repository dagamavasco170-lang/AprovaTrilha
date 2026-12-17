import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import vm from "node:vm";
import { describe, expect, it, vi } from "vitest";

const serviceWorkerSource = readFileSync(
  resolve(process.cwd(), "public/sw.js"),
  "utf8",
);

function createWorker(response) {
  let fetchHandler;
  let installHandler;
  const cache = {
    match: vi.fn(async () => null),
    put: vi.fn(async () => {}),
  };
  const self = {
    location: new URL("https://editalradar.test/"),
    registration: { scope: "https://editalradar.test/" },
    addEventListener: (type, handler) => {
      if (type === "fetch") fetchHandler = handler;
      if (type === "install") installHandler = handler;
    },
    setTimeout: () => 1,
    clearTimeout: vi.fn(),
  };
  const fetchMock = vi.fn(async () => response);

  vm.runInNewContext(serviceWorkerSource, {
    self,
    caches: { open: vi.fn(async () => cache) },
    fetch: fetchMock,
    URL,
    Promise,
    Set,
    AbortController,
    Response,
    Request,
  });

  return { cache, fetchHandler, installHandler, fetchMock };
}

function createRequest({ authorization, mode = "no-cors" } = {}) {
  const headers = new Headers();
  if (authorization) headers.set("authorization", "Bearer private-token");
  return {
    method: "GET",
    url: "https://editalradar.test/assets/app.js",
    destination: mode === "navigate" ? "" : "script",
    mode,
    headers,
  };
}

function createResponse(headers = {}) {
  return {
    ok: true,
    status: 200,
    type: "basic",
    headers: new Headers(headers),
    clone() {
      return this;
    },
  };
}

async function dispatchFetch(worker, request) {
  let responsePromise;
  worker.fetchHandler({
    request,
    respondWith(promise) {
      responsePromise = promise;
    },
  });
  return responsePromise ? responsePromise : null;
}

describe("política de cache do service worker", () => {
  it("recusa a instalação quando o app shell é marcado como privado", async () => {
    const worker = createWorker(
      createResponse({ "cache-control": "private, no-store" }),
    );
    let installPromise;
    worker.installHandler({
      waitUntil(promise) {
        installPromise = promise;
      },
    });

    await expect(installPromise).rejects.toThrow(
      "Refusing to cache a non-public app asset.",
    );
    expect(worker.cache.put).not.toHaveBeenCalled();
  });

  it("não consulta nem grava o cache para requisições autenticadas", async () => {
    const response = createResponse();
    const worker = createWorker(response);

    await dispatchFetch(worker, createRequest({ authorization: true }));

    expect(worker.fetchMock).toHaveBeenCalledOnce();
    expect(worker.cache.match).not.toHaveBeenCalled();
    expect(worker.cache.put).not.toHaveBeenCalled();
  });

  it.each([
    ["private", "cache-control"],
    ["no-store", "cache-control"],
    ["*", "vary"],
    ["Accept-Encoding, *", "vary"],
  ])("não persiste respostas com %s em %s", async (value, header) => {
    const worker = createWorker(createResponse({ [header]: value }));

    await dispatchFetch(worker, createRequest());

    expect(worker.cache.put).not.toHaveBeenCalled();
  });

  it("continua armazenando respostas públicas de assets estáticos", async () => {
    const worker = createWorker(
      createResponse({ "cache-control": "public, max-age=3600" }),
    );

    await dispatchFetch(worker, createRequest());

    expect(worker.cache.put).toHaveBeenCalledOnce();
  });

  it("não persiste navegações marcadas como privadas", async () => {
    const worker = createWorker(
      createResponse({ "cache-control": "private, no-store" }),
    );

    await dispatchFetch(worker, createRequest({ mode: "navigate" }));

    expect(worker.cache.put).not.toHaveBeenCalled();
  });
});
