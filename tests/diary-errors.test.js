import assert from "node:assert/strict";
import test from "node:test";
import { diaryKey, mountDiary } from "../web/diary.js";

class Element {
  children = [];
  checked = false;
  hidden = true;
  textContent = "";
  replaceChildren() {
    this.children = [];
  }
  append(child) {
    this.children.push(child);
  }
  setAttribute() {}
}
function fixture(t, { storage, native, current = () => "Happy" } = {}) {
  const elements = new Map();
  const el = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const owned = {
    document: { getElementById: el, createElement: () => new Element() },
    window: native
      ? {
          webkit: {
            messageHandlers: { privateDiary: { postMessage: native } },
          },
        }
      : {},
    localStorage: storage ?? {},
  };
  const originals = Object.fromEntries(
    Object.keys(owned).map((key) => [
      key,
      Object.getOwnPropertyDescriptor(globalThis, key),
    ]),
  );
  for (const [key, value] of Object.entries(owned))
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value,
    });
  t.after(() => {
    for (const [key, descriptor] of Object.entries(originals))
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
  });
  const close = mountDiary(current);
  const open = () => {
    el("diaryOpt").checked = true;
    return el("diaryOpt").onchange();
  };
  return { el, close, open };
}

test("diary does not read on mount; corrupted storage remains closed and is not overwritten", async (t) => {
  const calls = [];
  const f = fixture(t, {
    storage: {
      getItem(key) {
        calls.push(["load", key]);
        return "{broken";
      },
      setItem(...args) {
        calls.push(["save", ...args]);
      },
    },
  });
  assert.deepEqual(calls, []);
  await f.open();
  assert.deepEqual(calls, [["load", diaryKey]]);
  assert.equal(f.el("diaryPanel").hidden, true);
  assert.equal(f.el("diaryOpt").checked, false);
  assert.match(f.el("diaryNote").textContent, /unavailable/i);
  await f.el("saveFeeling").onclick();
  assert.deepEqual(calls, [["load", diaryKey]]);
});

test("diary reports failed saves and deletions without claiming either happened", async (t) => {
  const calls = [];
  const f = fixture(t, {
    storage: {
      getItem() {
        return "{}";
      },
      setItem(key) {
        calls.push(["save", key]);
        throw Error("full");
      },
      removeItem(key) {
        calls.push(["delete", key]);
        throw Error("permission");
      },
    },
  });
  await f.open();
  assert.equal(f.el("diaryPanel").hidden, false);
  await f.el("saveFeeling").onclick();
  assert.match(f.el("diaryNote").textContent, /could not save/i);
  assert.equal(f.el("monthEntries").children.length, 0);
  await f.el("deleteDiary").onclick();
  assert.match(f.el("diaryNote").textContent, /could not be verified/i);
  assert.deepEqual(calls, [
    ["save", diaryKey],
    ["delete", diaryKey],
  ]);
});

test("closing while the native diary loads prevents a stale response from reopening it", async (t) => {
  let complete, entered;
  const started = new Promise((resolve) => {
    entered = resolve;
  });
  const f = fixture(t, {
    native: (request) => {
      assert.deepEqual(request, { action: "load" });
      return new Promise((resolve) => {
        complete = resolve;
        entered();
      });
    },
  });
  const pending = f.open();
  await started;
  f.close();
  complete("{}");
  await pending;
  assert.equal(f.el("diaryOpt").checked, false);
  assert.equal(f.el("diaryPanel").hidden, true);
  assert.equal(f.el("monthEntries").children.length, 0);
});
