/* Only immutable app resources are eligible for offline caching. No messages, camera or diary data. */
const CACHE_NAME = "voiceback-shell-v4";
const LOCAL_FILES = [
  "/web/index.html",
  "/web/app.js",
  "/web/core.js",
  "/web/glasses.js",
  "/web/board.js",
  "/web/signals.js",
  "/web/diary.js",
  "/web/experience.js",
  "/web/experience.css",
  "/web/lab-signals.js",
  "/web/body-movements.js",
  "/web/local-translation.js",
  "/web/languages.js",
  "/web/vault.js",
  "/web/voiceback.webmanifest",
  "/web/voiceback-192.svg",
  "/web/voiceback-512.svg",
  "/assets/vision.mjs",
  "/assets/face_landmarker.task",
  "/assets/hand_landmarker.task",
  "/assets/wasm/vision_wasm_internal.js",
  "/assets/wasm/vision_wasm_internal.wasm",
  "/assets/wasm/vision_wasm_nosimd_internal.js",
  "/assets/wasm/vision_wasm_nosimd_internal.wasm",
];
const OPTIONAL_POSE = "/assets/pose_landmarker_lite.task";
const SAFE_FILES = new Set([...LOCAL_FILES, OPTIONAL_POSE]);

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(
        LOCAL_FILES.map((file) => new Request(file, { cache: "reload" })),
      );
      // Optional model installs are local setup choices; missing Pose cannot disable the shell.
      try {
        await cache.add(new Request(OPTIONAL_POSE, { cache: "reload" }));
      } catch {
        /* Continue with face and hand assets only. */
      }
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith("voiceback-shell-") && name !== CACHE_NAME)
          await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.search
  )
    return;
  const file = url.pathname === "/" ? "/web/index.html" : url.pathname;
  if (!SAFE_FILES.has(file)) return;
  event.respondWith(
    (async () => {
      // A single versioned cache prevents mixing old app HTML with new module versions mid-update.
      const cache = await caches.open(CACHE_NAME);
      return (await cache.match(file)) ?? fetch(request);
    })(),
  );
});
