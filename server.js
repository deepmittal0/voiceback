import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
const roots = { web: "web", assets: "assets" };
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".wasm": "application/wasm",
  ".css": "text/css",
};
http
  .createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, "http://localhost").pathname;
      const parts = (pathname === "/" ? "/web/index.html" : pathname)
        .split("/")
        .slice(1);
      if (
        !roots[parts[0]] ||
        parts.some((p) => !/^[-.\w]+$/.test(p) || p === "..")
      )
        throw Error();
      const file = parts.join("/");
      const body = await readFile(file);
      res.writeHead(200, {
        "Content-Type": types[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end();
    }
  })
  .listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
    console.log("Voiceback on http://127.0.0.1:" + (process.env.PORT || 4173)),
  );
