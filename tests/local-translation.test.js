import assert from "node:assert/strict";
import test from "node:test";
import { createLocalTranslation } from "../web/local-translation.js";

function fixture(initial = "downloadable") {
  const calls = [];
  const platform = {
    navigator: { userActivation: { isActive: false } },
    Translator: {
      async availability(pair) {
        calls.push(["status", pair]);
        return initial;
      },
      async create(options) {
        calls.push(["create", options]);
        return {
          async translate(text) {
            calls.push(["text", text]);
            return "नमस्ते";
          },
          destroy() {
            calls.push(["destroy"]);
          },
        };
      },
    },
  };
  return { calls, platform, client: createLocalTranslation({ platform }) };
}

test("does nothing until explicitly enabled; rejects unsupported platforms and non-text input", async () => {
  const { calls, client } = fixture();
  assert.equal((await client.translate("Hi", "en", "hi")).state, "disabled");
  assert.equal((await client.prepare("en", "hi")).state, "disabled");
  assert.deepEqual(calls, []);
  client.setEnabled(true);
  assert.equal(
    (await client.translate(new Uint8Array([1, 2]), "en", "ar")).state,
    "empty",
  );
  assert.equal(
    (await client.translate("Hi", "en", "pcm-NG")).state,
    "unsupported",
  );
  const unsupported = createLocalTranslation({ platform: {} });
  unsupported.setEnabled(true);
  assert.equal((await unsupported.status("en", "hi")).state, "unsupported");
  assert.deepEqual(await unsupported.translate("مرحبًا", "ar-SA", "ar"), {
    state: "ready",
    text: "مرحبًا",
  });
});

test("unprepared transcript never starts a model even with an available pack", async () => {
  for (const [availability, state] of [
    ["available", "pack-needs-setup"],
    ["downloadable", "pack-missing"],
    ["downloading", "pack-downloading"],
    ["unavailable", "unsupported"],
  ]) {
    const { calls, client } = fixture(availability);
    client.setEnabled(true);
    assert.deepEqual(await client.translate("Sensitive text", "en", "hi"), {
      state,
    });
    assert.equal((await client.prepare("en", "hi")).state, "pack-missing");
    assert.equal(
      calls.some(([name]) => name !== "status"),
      false,
    );
  }
});

test("explicit setup carries no transcript; prepared exact pairs translate only after setup", async () => {
  const { calls, platform, client } = fixture();
  client.setEnabled(true);
  platform.navigator.userActivation.isActive = true;
  assert.equal((await client.prepare("en-US", "hi-IN")).state, "ready");
  platform.navigator.userActivation.isActive = false;
  assert.deepEqual(Object.keys(calls[0][1]).sort(), [
    "signal",
    "sourceLanguage",
    "targetLanguage",
  ]);
  assert.equal(calls[0][1].sourceLanguage, "en");
  assert.equal(calls[0][1].targetLanguage, "hi");
  assert.deepEqual(await client.translate("Hello", "en", "hi"), {
    state: "ready",
    text: "नमस्ते",
  });
  assert.equal(
    (await client.translate("Hello", "en", "ar")).state,
    "pack-missing",
  );
  client.setEnabled(false);
  assert.equal(calls.at(-1)[0], "destroy");
  client.setEnabled(true);
  assert.equal(
    (await client.translate("Hello", "en", "hi")).state,
    "pack-missing",
  );
});

test("disabling during setup aborts and destroys a late translator", async () => {
  const { platform, client } = fixture();
  let complete,
    signal,
    destroyed = false;
  platform.Translator.create = (options) => {
    signal = options.signal;
    return new Promise((resolve) => {
      complete = resolve;
    });
  };
  platform.navigator.userActivation.isActive = true;
  client.setEnabled(true);
  const setup = client.prepare("hi", "ar");
  assert.equal((await client.status("hi", "ar")).state, "pack-downloading");
  client.setEnabled(false);
  assert.equal(signal.aborted, true);
  complete({
    destroy() {
      destroyed = true;
    },
  });
  assert.equal((await setup).state, "disabled");
  assert.equal(destroyed, true);
});

test("classifies failed setup and oversized text without returning the source", async () => {
  const { platform, client } = fixture();
  platform.navigator.userActivation.isActive = true;
  client.setEnabled(true);
  platform.Translator.create = async () => {
    throw new DOMException("Blocked", "NotSupportedError");
  };
  assert.deepEqual(await client.prepare("ar", "hi"), { state: "unsupported" });
  platform.Translator.create = async () => ({
    async translate() {
      throw new DOMException("Too long", "QuotaExceededError");
    },
  });
  await client.prepare("ar", "hi");
  assert.deepEqual(await client.translate("input", "ar", "hi"), {
    state: "input-too-long",
  });
});

test("native translation receives only opted-in text and never falls back to a browser backend", async () => {
  const calls = [];
  const client = createLocalTranslation({
    platform: {
      webkit: {
        messageHandlers: {
          localTranslation: {
            async postMessage(message) {
              calls.push(message);
              return message.action === "status"
                ? { state: "ready" }
                : { state: "ready", text: "नमस्ते" };
            },
          },
        },
      },
    },
  });
  assert.equal((await client.translate("Hi", "en", "hi")).state, "disabled");
  assert.equal(calls.length, 0);
  client.setEnabled(true);
  assert.equal(
    (await client.translate("Hi", "en", "hi")).state,
    "pack-needs-setup",
  );
  assert.ok(calls.every((m) => !m.text));
  assert.equal((await client.prepare("en", "hi")).state, "ready");
  assert.deepEqual(await client.translate("Hi", "en", "hi"), {
    state: "ready",
    text: "नमस्ते",
  });
  client.setEnabled(false);
  assert.equal((await client.translate("Hi", "en", "hi")).state, "disabled");
});
