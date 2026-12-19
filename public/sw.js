const CACHE_NAME = "editalradar-app-v10";
const APP_SHELL = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./favicon.svg",
  "./pwa-icon.svg",
];

function canCacheResponse(request, response) {
  if (request.headers.has("authorization")) return false;
  if (!response.ok || response.type === "opaque") return false;

  const cacheControl = response.headers.get("cache-control") || "";
  const restrictedCacheDirective =
    /(?:^|,)\s*(?:private|no-store)(?:\s*(?:=|,|$))/i;
  if (restrictedCacheDirective.test(cacheControl)) {
    return false;
  }

  const vary = response.headers.get("vary") || "";
  if (vary.split(",").some((value) => value.trim() === "*")) return false;
  return true;
}

function requiresRevalidation(response) {
  const cacheControl = response.headers.get("cache-control") || "";
  return /(?:^|,)\s*no-cache(?:\s*(?:=|,|$))/i.test(cacheControl);
}

async function cachePublicAsset(cache, url) {
  const request = new Request(url);
  const response = await fetch(request);
  if (!canCacheResponse(request, response)) {
    throw new Error("Refusing to cache a non-public app asset.");
  }
  await cache.put(request, response.clone());
}

async function precacheAppShell() {
  const cache = await caches.open(CACHE_NAME);
  const shellUrls = APP_SHELL.map(
    (path) => new URL(path, self.registration.scope).href,
  );
  const requiredShellUrls = shellUrls.slice(0, 2);
  const optionalShellUrls = shellUrls.slice(2);

  // The document and app root are required for recovery; icons/manifest are
  // optional and must not prevent a safe service-worker update.
  await Promise.all(
    requiredShellUrls.map((url) => cachePublicAsset(cache, url)),
  );
  await Promise.allSettled(
    optionalShellUrls.map((url) => cachePublicAsset(cache, url)),
  );

  // Include Vite's fingerprinted JS/CSS bundles so the app can boot offline
  // immediately after its first successful online visit.
  const indexUrl = new URL("./index.html", self.registration.scope).href;
  const indexResponse = await cache.match(indexUrl);
  if (!indexResponse) return;

  const markup = await indexResponse.text();
  const assetPaths = [
    ...markup.matchAll(
      /(?:src|href)\s*=\s*["']([^"']+\.(?:m?js|css)(?:\?[^"']*)?)["']/gi,
    ),
  ]
    .map((match) => new URL(match[1], self.registration.scope))
    .filter((url) => url.origin === self.location.origin)
    .map((url) => url.href);

  if (assetPaths.length > 0) {
    // The entry bundles are required to boot offline. Keep the current worker
    // active if any required JavaScript or CSS asset cannot be cached yet.
    await Promise.all(
      [...new Set(assetPaths)].map((url) => cachePublicAsset(cache, url)),
    );
  }
}

self.addEventListener("install", (event) => {
  event.waitUntil(precacheAppShell().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith("editalradar-app-") && key !== CACHE_NAME,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Authenticated requests must never read from or write to the shared
  // origin cache, even when the response URL matches a previously cached asset.
  if (request.headers.has("authorization")) {
    event.respondWith(fetch(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const controller = new AbortController();
        const timeoutId = self.setTimeout(() => controller.abort(), 4500);
        try {
          // Em redes instáveis, não deixa a navegação presa indefinidamente antes do cache.
          const response = await fetch(request, { signal: controller.signal });
          const cache = await caches.open(CACHE_NAME);
          if (canCacheResponse(request, response)) {
            await cache.put(request, response.clone()).catch(() => {});
            return response;
          }

          // Preserva a última versão funcional durante falhas temporárias do servidor.
          if (
            response.status >= 500 ||
            response.status === 408 ||
            response.status === 429
          ) {
            const exactPage = await cache.match(request);
            const appShell = await cache.match(
              new URL("./index.html", self.registration.scope).href,
            );
            return exactPage || appShell || response;
          }
          return response;
        } catch {
          const cache = await caches.open(CACHE_NAME);
          const exactPage = await cache.match(request);
          const appShell = await cache.match(
            new URL("./index.html", self.registration.scope).href,
          );
          return exactPage || appShell || Response.error();
        } finally {
          self.clearTimeout(timeoutId);
        }
      })(),
    );
    return;
  }

  const isStaticAsset =
    ["script", "style", "worker", "font", "image"].includes(
      request.destination,
    ) || url.pathname.endsWith(".webmanifest");
  if (!isStaticAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Asset pre-caching can use a request without the Origin header,
      // while modulepreload later includes it. Ignore Vary so the same
      // same-origin bundle remains available when offline.
      const cached = await cache.match(request, { ignoreVary: true });
      if (cached && !requiresRevalidation(cached)) return cached;

      try {
        const response = await fetch(request);
        if (canCacheResponse(request, response)) {
          await cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      } catch {
        // no-cache responses are revalidated online, but remain an offline
        // fallback when the network is unavailable.
        return cached || Response.error();
      }
    }),
  );
});
