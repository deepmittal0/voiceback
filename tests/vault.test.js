import test from "node:test";
import assert from "node:assert/strict";
import { newSalt, vaultKey, seal, unlock, vaultStore } from "../web/vault.js";
import { Dictionary, features } from "../web/core.js";
test("vault has ciphertext only, new nonce, wrong-password and tamper rejection", async () => {
  const pass = "example passphrase";
  const salt = newSalt(),
    key = await vaultKey(pass, salt);
  const d = new Dictionary();
  d.train(
    "Private text",
    Array.from({ length: 12 }, (_, i) => {
      const frame = features(
        null,
        Array.from({ length: 21 }, (_, j) => ({ x: j / 50, y: j / 90, z: 0 })),
      );
      frame[4] += i * 0.04;
      return frame;
    }),
  );
  const snapshot = d.snapshot(),
    one = await seal(key, salt, snapshot),
    two = await seal(key, salt, snapshot);
  assert.notEqual(one.iv, two.iv);
  assert.ok(!JSON.stringify(one).includes("Private text"));
  assert.equal(
    Dictionary.fromSnapshot((await unlock(pass, one)).snapshot).count(
      "private text",
    ),
    1,
  );
  await assert.rejects(unlock("a different password", one));
  await assert.rejects(
    unlock(pass, {
      ...one,
      ciphertext:
        (one.ciphertext[0] === "0" ? "1" : "0") + one.ciphertext.slice(1),
    }),
  );
});
test("native adapter passes only a sealed envelope and clears it on delete", async () => {
  let value = null;
  const store = vaultStore({
    async postMessage(m) {
      if (m.action === "save") value = m.value;
      if (m.action === "delete") value = null;
      return value;
    },
  });
  assert.equal(await store("read"), null);
  await store("save", { version: 1, ciphertext: "encrypted" });
  assert.deepEqual(await store("read"), {
    version: 1,
    ciphertext: "encrypted",
  });
  await store("delete");
  assert.equal(await store("read"), null);
});
