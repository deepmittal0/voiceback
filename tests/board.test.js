import test from "node:test";
import assert from "node:assert/strict";
import { parseBoard, defaultBoard } from "../web/board.js";
const good = () => defaultBoard(["Yes", "Pause"]);
test("OBF preserves text, numeric IDs, blank cells and vocalization", () => {
  const b = good();
  b.buttons[0].id = 1;
  b.buttons[0].vocalization = "Yes please";
  b.grid = {
    rows: 2,
    columns: 2,
    order: [
      [null, 1],
      ["2", null],
    ],
  };
  assert.deepEqual(parseBoard(JSON.stringify(b)), b);
});
test("OBF rejects ambiguous references, unknown features, media and oversized input", () => {
  for (const change of [
    (b) => (b.buttons[1].id = 1),
    (b) => (b.grid.order = [[1, 1]]),
    (b) => (b.grid.rows = 8),
    (b) => (b.grid.order = [[null, 1]]),
    (b) => (b.buttons[0].action = "speak"),
    (b) => (b.images = [{ url: "https://example.invalid" }]),
    (b) => (b.buttons[0].label = "a".repeat(81)),
    (b) => (b.format = "open-board-9"),
    (b) => (b.license = { type: "private" }),
  ]) {
    const b = good();
    change(b);
    assert.throws(() => parseBoard(JSON.stringify(b)));
  }
  assert.throws(() => parseBoard(" ".repeat(65537)));
});
