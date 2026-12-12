import test from "node:test";
import assert from "node:assert/strict";
import { catalog, translationCode } from "../web/languages.js";
import { localVoice } from "../web/experience.js";
test("all requested locales are separate and untested; dialect gaps stay unsupported", () => {
  assert.equal(catalog.length, 30);
  assert.equal(new Set(catalog.map((l) => l.id)).size, 30);
  assert.ok(catalog.every((l) => l.nativeSpeakerTest === "untested"));
  for (const code of ["pcm-NG", "arz-EG", "pnb-Arab-PK", "yue-HK", "wuu-CN"])
    assert.equal(translationCode(code), null);
  assert.equal(translationCode("mr-IN"), "mr");
  assert.equal(translationCode("bn-IN"), "bn");
  assert.equal(
    localVoice([{ lang: "zh-CN", localService: true }], "yue-HK"),
    undefined,
  );
});
