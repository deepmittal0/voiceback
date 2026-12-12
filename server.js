import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = fileURLToPath(new URL(".", import.meta.url));
const allowedRoots = new Set(["web", "assets"]);
const contentTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".webmanifest", "application/manifest+json; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".gif", "image/gif"],
  [".wasm", "application/wasm"],
]);
const isWithin = (directory, target) => {
  const relative = path.relative(directory, target);
  return (
    relative !== "" &&
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(".." + path.sep)
  );
};

export function createVoicebackServer(root = projectRoot) {
  return http.createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    const finish = (code) => {
      res.writeHead(code);
      res.end();
    };
    // Do not let the local server answer arbitrary Host names.
    if (
      !/^(?:localhost|127\.0\.0\.1)(?::[0-9]{1,5})?$/i.test(
        req.headers.host ?? "",
      )
    )
      return finish(403);
    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return finish(405);
    }
    const rawPath = req.url?.split("?", 1)[0];
    if (!rawPath?.startsWith("/")) return finish(404);
    const servedPath = rawPath === "/" ? "/web/index.html" : rawPath;
    const [directory, ...parts] = servedPath.slice(1).split("/");
    if (
      !allowedRoots.has(directory) ||
      !parts.length ||
      parts.some((part) => !/^[A-Za-z\d_][A-Za-z\d_.-]*$/.test(part))
    )
      return finish(404);
    try {
      const realRoot = await realpath(root);
      const publicRoot = path.join(realRoot, directory);
      if ((await realpath(publicRoot)) !== publicRoot) return finish(404);
      const filename = await realpath(path.join(publicRoot, ...parts));
      if (!isWithin(publicRoot, filename)) return finish(404);
      const info = await stat(filename);
      if (!info.isFile()) return finish(404);
      const headers = {
        "Content-Type":
          contentTypes.get(path.extname(servedPath)) ??
          "application/octet-stream",
        "Content-Length": info.size,
      };
      if (servedPath === "/web/voiceback-sw.js")
        headers["Service-Worker-Allowed"] = "/";
      const body = req.method === "HEAD" ? undefined : await readFile(filename);
      res.writeHead(200, headers);
      res.end(body);
    } catch {
      // Keep filesystem paths and permission information out of responses.
      finish(404);
    }
  });
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  const server = createVoicebackServer();
  server.listen(Number(process.env.PORT ?? 4173), "127.0.0.1", () =>
    console.log("Voiceback on http://127.0.0.1:" + server.address().port),
  );
}
