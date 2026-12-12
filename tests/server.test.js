import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createVoicebackServer } from "../server.js";

const withServer = async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "voiceback-static-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, "web"));
  await mkdir(path.join(root, "assets"));
  for (const [name, text] of Object.entries({
    "web/index.html": "<h1>Voiceback</h1>",
    "web/voiceback-sw.js": "/* worker */",
    "web/manifest.webmanifest": "{}",
    "assets/model.task": "test-only-model",
    "private.txt": "not a public asset",
  }))
    await writeFile(path.join(root, name), text);
  await symlink(
    path.join(root, "private.txt"),
    path.join(root, "web", "outside.txt"),
  );
  const server = createVoicebackServer(root);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  return (pathname, { method = "GET", host } = {}) =>
    new Promise((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: server.address().port,
          path: pathname,
          method,
          headers: host ? { Host: host } : {},
        },
        (res) => {
          let body = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => (body += chunk));
          res.on("end", () =>
            resolve({ body, headers: res.headers, status: res.statusCode }),
          );
          res.on("error", reject);
        },
      );
      req.on("error", reject);
      req.end();
    });
};

test("serves the app and named assets with MIME and no-store", async (t) => {
  const request = await withServer(t);
  const app = await request("/?launch=1");
  assert.equal(app.status, 200);
  assert.equal(app.body, "<h1>Voiceback</h1>");
  assert.equal(app.headers["content-type"], "text/html; charset=utf-8");
  assert.equal(app.headers["cache-control"], "no-store");
  assert.equal(app.headers["x-content-type-options"], "nosniff");
  const asset = await request("/assets/model.task");
  assert.equal(asset.status, 200);
  assert.equal(asset.headers["content-type"], "application/octet-stream");
});
test("serves the manifest, grants only the app worker root scope, and supports HEAD", async (t) => {
  const request = await withServer(t);
  const manifest = await request("/web/manifest.webmanifest");
  assert.equal(
    manifest.headers["content-type"],
    "application/manifest+json; charset=utf-8",
  );
  assert.equal(manifest.headers["service-worker-allowed"], undefined);
  const worker = await request("/web/voiceback-sw.js", { method: "HEAD" });
  assert.equal(worker.status, 200);
  assert.equal(worker.headers["content-length"], String("/* worker */".length));
  assert.equal(worker.headers["service-worker-allowed"], "/");
  assert.equal(worker.body, "");
});
test("rejects unsupported methods, nonlocal hosts and nonpublic file paths without details", async (t) => {
  const request = await withServer(t);
  const rejected = await request("/", { method: "POST" });
  assert.equal(rejected.status, 405);
  assert.equal(rejected.headers.allow, "GET, HEAD");
  assert.equal((await request("/", { host: "voiceback.invalid" })).status, 403);
  for (const name of [
    "/private.txt",
    "/web/outside.txt",
    "/web/missing.js",
    "/web/",
    "/web//index.html",
    "/web/./index.html",
    "/web/%69ndex.html",
    "/assets",
  ]) {
    const result = await request(name);
    assert.equal(result.status, 404, name);
    assert.equal(result.body, "");
  }
});
