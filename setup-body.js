import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";

const model = "pose_landmarker_lite";
const url =
  "https://storage.googleapis.com/mediapipe-models/pose_landmarker/" +
  model +
  "/float16/1/" +
  model +
  ".task";
const hash = "59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a";
const res = await fetch(url, {
  signal: AbortSignal.timeout(30000),
  redirect: "error",
});
if (!res.ok) throw new Error("Pose model download failed: " + res.status);
const bytes = Buffer.from(await res.arrayBuffer());
if (createHash("sha256").update(bytes).digest("hex") !== hash)
  throw new Error("Pose model checksum mismatch");
await mkdir(new URL("./assets/", import.meta.url), { recursive: true });
await writeFile(new URL("./assets/" + model + ".task", import.meta.url), bytes);
console.log("Verified Pose Landmarker Lite model is available locally.");
