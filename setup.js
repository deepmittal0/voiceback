import { mkdir, cp, copyFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const expected = {
  face_landmarker:
    "64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff",
  hand_landmarker:
    "fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1",
};
await mkdir("assets", { recursive: true });
const pkg = "node_modules/@mediapipe/tasks-vision/";
await cp(pkg + "wasm", "assets/wasm", { recursive: true });
await copyFile(pkg + "vision_bundle.mjs", "assets/vision.mjs");
for (const name of ["face_landmarker", "hand_landmarker"]) {
  const url =
    "https://storage.googleapis.com/mediapipe-models/" +
    name +
    "/" +
    name +
    "/float16/1/" +
    name +
    ".task";
  const res = await fetch(url);
  if (!res.ok) throw Error(url + " " + res.status);
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (createHash("sha256").update(bytes).digest("hex") !== expected[name])
    throw Error("Model checksum mismatch: " + name);
  await writeFile("assets/" + name + ".task", bytes);
}
