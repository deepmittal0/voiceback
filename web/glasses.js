// In-memory native frame source. The bridge exposes only the most recent frame.
export const glasses = window.webkit?.messageHandlers?.glassesCamera;
export async function nextGlassesFrame() {
  const encoded = await glasses.postMessage("frame");
  if (!encoded) return null;
  const frame = new Image();
  frame.src = "data:image/jpeg;base64," + encoded;
  await frame.decode();
  return frame;
}
