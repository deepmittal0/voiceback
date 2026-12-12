// Original, text-only Open Board Format reader. All fields are allowlisted.
export const maxBytes = 65536;
function requireValue(ok, message) {
  if (!ok) throw Error(message);
}
function fields(object, allowed) {
  requireValue(
    object &&
      typeof object === "object" &&
      !Array.isArray(object) &&
      Object.keys(object).every((k) => allowed.includes(k)),
    "Unsupported board fields. Use a text-only single board.",
  );
}
function textValue(value) {
  requireValue(
    typeof value === "string" &&
      value.trim().length &&
      value.length <= 80 &&
      !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value),
    "Invalid text (1–80 printable characters required).",
  );
  return value;
}
function id(value) {
  if (Number.isSafeInteger(value)) return String(value);
  return textValue(value);
}
export function parseBoard(source) {
  requireValue(
    typeof source === "string" &&
      new TextEncoder().encode(source).length <= maxBytes,
    "Board exceeds 64 KiB.",
  );
  const b = JSON.parse(source.replace(/^\uFEFF/, ""));
  fields(b, [
    "format",
    "id",
    "locale",
    "name",
    "grid",
    "buttons",
    "images",
    "sounds",
  ]);
  requireValue(b.format === "open-board-0.1", "Expected open-board-0.1.");
  id(b.id);
  textValue(b.name);
  textValue(b.locale);
  requireValue(
    [b.images, b.sounds].every(
      (v) => v === undefined || (Array.isArray(v) && v.length === 0),
    ),
    "Media boards are unsupported.",
  );
  fields(b.grid, ["rows", "columns", "order"]);
  const { rows, columns, order } = b.grid;
  requireValue(
    [rows, columns].every((n) => Number.isInteger(n) && n >= 1 && n <= 8) &&
      Array.isArray(order) &&
      order.length === rows &&
      order.every((r) => Array.isArray(r) && r.length === columns),
    "Invalid grid (maximum 8 × 8).",
  );
  requireValue(
    Array.isArray(b.buttons) &&
      b.buttons.length > 0 &&
      b.buttons.length <= rows * columns,
    "Invalid button count.",
  );
  const ids = new Set();
  for (const button of b.buttons) {
    fields(button, ["id", "label", "vocalization"]);
    const key = id(button.id);
    requireValue(!ids.has(key), "Duplicate button ID.");
    ids.add(key);
    textValue(button.label);
    if (button.vocalization !== undefined) textValue(button.vocalization);
  }
  for (const key of order.flat())
    if (key !== null)
      requireValue(ids.delete(id(key)), "Unknown or repeated grid button.");
  requireValue(ids.size === 0, "Unplaced board button.");
  return b;
}
export function defaultBoard(labels) {
  return {
    format: "open-board-0.1",
    id: "voiceback",
    locale: "en",
    name: "Quick phrases",
    buttons: labels.map((label, i) => ({ id: String(i + 1), label })),
    grid: {
      rows: 1,
      columns: labels.length,
      order: [labels.map((_, i) => String(i + 1))],
    },
    images: [],
    sounds: [],
  };
}
export function mountBoard(prepare) {
  const el = (id) => document.getElementById(id),
    container = el("board");
  const initial = defaultBoard(
    [...container.querySelectorAll("button")].map((b) => b.textContent),
  );
  let current,
    revision = 0;
  function show(board) {
    current = board;
    container.setAttribute("aria-label", board.name);
    container.replaceChildren();
    const buttons = new Map(board.buttons.map((b) => [String(b.id), b]));
    for (const row of board.grid.order) {
      const group = document.createElement("div");
      for (const key of row) {
        if (key === null) continue;
        const def = buttons.get(String(key)),
          button = document.createElement("button");
        button.textContent = def.label;
        button.onclick = () => prepare(def.vocalization ?? def.label);
        group.append(button);
      }
      container.append(group);
    }
  }
  show(initial);
  el("boardFile").onchange = async (event) => {
    const ticket = ++revision,
      file = event.target.files[0];
    if (!file) return;
    try {
      requireValue(file.size <= maxBytes, "Board exceeds 64 KiB.");
      const board = parseBoard(await file.text());
      if (ticket !== revision) return;
      prepare(null);
      show(board);
      el("boardStatus").textContent = "Loaded " + board.name;
    } catch (e) {
      if (ticket === revision)
        el("boardStatus").textContent = "Could not load board. " + e.message;
    } finally {
      if (ticket === revision) event.target.value = "";
    }
  };
  el("boardReset").onclick = () => {
    revision++;
    prepare(null);
    show(initial);
    el("boardStatus").textContent = "Default board restored.";
  };
  el("boardSave").onclick = async () => {
    const file = new File(
      [JSON.stringify(current, null, 2)],
      "voiceback-board.obf",
      { type: "application/json" },
    );
    try {
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
      const url = URL.createObjectURL(file),
        a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      el("boardStatus").textContent =
        e.name === "AbortError"
          ? "Export cancelled."
          : "File export unavailable here.";
    }
  };
}
