const enc = new TextEncoder(),
  dec = new TextDecoder();
const VERSION = 1,
  MAX = 2_000_000;
const aad = enc.encode("Voiceback phrase vault v1");
const hex = (bytes) =>
  Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const unhex = (str, min, max) => {
  if (
    typeof str !== "string" ||
    str.length % 2 ||
    str.length < min * 2 ||
    str.length > max * 2 ||
    !/^[0-9a-f]+$/.test(str)
  )
    throw Error("Invalid vault envelope.");
  return Uint8Array.from(str.match(/../g), (b) => parseInt(b, 16));
};
export async function vaultKey(passphrase, salt) {
  if (
    typeof passphrase !== "string" ||
    passphrase.length < 12 ||
    passphrase.length > 256
  )
    throw Error("Use a passphrase of 12–256 characters.");
  const source = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600000 },
    source,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export function newSalt() {
  return crypto.getRandomValues(new Uint8Array(16));
}
export async function seal(key, salt, snapshot) {
  const data = enc.encode(JSON.stringify(snapshot)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  if (data.length > MAX - 16) throw Error("Phrase vault is full.");
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    data,
  );
  return {
    version: VERSION,
    salt: hex(salt),
    iv: hex(iv),
    ciphertext: hex(new Uint8Array(ct)),
  };
}
export async function unlock(passphrase, envelope) {
  if (envelope?.version !== VERSION) throw Error("Unknown vault format.");
  const salt = unhex(envelope.salt, 16, 16),
    iv = unhex(envelope.iv, 12, 12),
    data = unhex(envelope.ciphertext, 16, MAX);
  const key = await vaultKey(passphrase, salt);
  const raw = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    key,
    data,
  );
  return { key, salt, snapshot: JSON.parse(dec.decode(raw)) };
}
export function vaultStore(
  native = globalThis.webkit?.messageHandlers?.phraseVault,
) {
  if (native)
    return (action, value) =>
      native
        .postMessage({
          action,
          ...(value === undefined ? {} : { value: JSON.stringify(value) }),
        })
        .then((result) =>
          action === "read" && result ? JSON.parse(result) : result,
        );
  return async (action, value) => {
    if (action === "read") {
      const existing = await new Promise((resolve, reject) => {
        const request = indexedDB.open("voiceback-phrases");
        request.onupgradeneeded = () => request.transaction.abort(); // A read must not create storage.
        request.onsuccess = () => resolve(request.result);
        request.onerror = () =>
          request.error?.name === "AbortError"
            ? resolve(null)
            : reject(request.error);
      });
      if (!existing) return null;
      try {
        return await transaction(existing, action, value);
      } finally {
        existing.close();
      }
    }
    const db = await new Promise((resolve, reject) => {
      const r = indexedDB.open("voiceback-phrases", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("vault");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    try {
      return await transaction(db, action, value);
    } finally {
      db.close();
    }
  };
}
function transaction(db, action, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "vault",
      action === "read" ? "readonly" : "readwrite",
    );
    const vault = tx.objectStore("vault");
    const r =
      action === "read"
        ? vault.get("sealed")
        : action === "save"
          ? vault.put(value, "sealed")
          : vault.delete("sealed");
    tx.oncomplete = () => resolve(r.result ?? null);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
export function mountVault({ snapshot, restore, forget }) {
  const el = (id) => document.getElementById(id),
    report = (text) => (el("vaultStatus").textContent = text);
  const store = vaultStore();
  let key,
    salt,
    epoch = 0,
    busy = false;
  function lock() {
    epoch++;
    key = null;
    salt = null;
    el("vaultPass").value = "";
    el("vaultSave").disabled = true;
  }
  function guarded(action) {
    return async () => {
      if (busy) return;
      busy = true;
      const ticket = epoch;
      try {
        await action(ticket);
      } catch {
        if (ticket === epoch)
          report(
            "Could not complete the vault action. Existing saved phrases were not replaced.",
          );
      } finally {
        busy = false;
        el("vaultPass").value = "";
      }
    };
  }
  el("vaultOpen").onclick = guarded(async (ticket) => {
    const passphrase = el("vaultPass").value;
    const existing = await store("read");
    const verified = existing ? await unlock(passphrase, existing) : null;
    const nextSalt = verified?.salt ?? newSalt();
    const nextKey = verified?.key ?? (await vaultKey(passphrase, nextSalt));
    if (ticket !== epoch) return;
    if (verified) restore(verified.snapshot);
    key = nextKey;
    salt = nextSalt;
    el("vaultSave").disabled = false;
    report(
      existing
        ? "Vault unlocked. Save to keep edits."
        : "Ready to save. Nothing is stored until you choose Save.",
    );
  });
  el("vaultSave").onclick = guarded(async (ticket) => {
    if (!key) return;
    const sealed = await seal(key, salt, snapshot());
    if (ticket !== epoch) return;
    await store("save", sealed);
    if (ticket === epoch) report("Encrypted phrases saved on this device.");
  });
  el("vaultLock").onclick = () => {
    lock();
    forget();
    report("Vault locked. In-memory phrases cleared.");
  };
  el("vaultDelete").onclick = guarded(async (ticket) => {
    if (!el("vaultConfirmDelete").checked) {
      report("Check the confirmation box before deleting all phrases.");
      return;
    }
    await store("delete");
    if (ticket !== epoch) return;
    lock();
    forget();
    el("vaultConfirmDelete").checked = false;
    report("Deleted all saved and in-memory phrases.");
  });
  return lock;
}
