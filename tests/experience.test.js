import test from "node:test";
import assert from "node:assert/strict";
import {
  helpPhrases,
  languageOf,
  localVoice,
  makeLocalRecognition,
  mountHelp,
  mountListening,
  mountSwitch,
  mountTabs,
  speakLocal,
} from "../web/experience.js";

test("Hindi and Arabic choose a matching local voice and never a remote voice", () => {
  const remoteHindi = { lang: "hi-IN", localService: false };
  const wrongLanguage = { lang: "en-US", localService: true };
  const localArabic = { lang: "ar-AE", localService: true };
  const calls = [];
  class Utterance {
    constructor(text) {
      this.text = text;
    }
  }
  const browser = {
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: {
      getVoices: () => [remoteHindi, wrongLanguage, localArabic],
      cancel() {
        calls.push("cancel");
      },
      speak(utterance) {
        calls.push(utterance);
      },
    },
  };
  assert.equal(localVoice([remoteHindi, wrongLanguage], "hi-IN"), undefined);
  assert.equal(speakLocal("शुक्रिया", "hi-IN", browser), false);
  assert.deepEqual(calls, []);
  assert.equal(speakLocal("شكراً", "ar-SA", browser), true);
  assert.equal(calls[1].voice, localArabic);
  assert.equal(calls[1].lang, "ar-AE");
  assert.equal(calls[1].text, "شكراً");
  assert.equal(languageOf("not-a-supported-locale"), "en-US");
  assert.equal(helpPhrases["hi-IN"], "मुझे मदद चाहिए");
});

test("on-device recognition checks a local installed pack before it can start", async () => {
  let options;
  let starts = 0;
  class Local {
    processLocally = false;
    static async available(value) {
      options = value;
      return "available";
    }
    start() {
      starts++;
    }
  }
  const { recognition } = await makeLocalRecognition(
    { SpeechRecognition: Local },
    "hi-IN",
  );
  assert.equal(recognition.processLocally, true);
  assert.equal(recognition.lang, "hi-IN");
  assert.deepEqual(options, { langs: ["hi-IN"], processLocally: true });
  assert.equal(recognition.interimResults, false);
  assert.equal(starts, 0);
});

test("recognition refuses a remote-only API, missing language pack and ignored local setting", async () => {
  class Remote {}
  class Legacy {
    static async available() {
      throw Error("must not call");
    }
  }
  class Missing {
    processLocally = false;
    static async available() {
      return "downloadable";
    }
    static install() {
      throw Error("must not download");
    }
  }
  class ReadbackFails {
    get processLocally() {
      return false;
    }
    set processLocally(_value) {}
    static available() {
      throw Error("must not call");
    }
  }
  for (const SpeechRecognition of [Remote, Legacy, Missing, ReadbackFails]) {
    const r = await makeLocalRecognition({ SpeechRecognition }, "ar-SA");
    assert.equal(r.recognition, undefined);
    assert.equal(typeof r.unavailable, "string");
  }
});

test("camera-free help invokes only the prepare callback on explicit activation", () => {
  const button = new EventTarget();
  let prepared = 0;
  mountHelp(button, () => {
    prepared++;
  });
  assert.equal(prepared, 0);
  button.dispatchEvent(new Event("click"));
  assert.equal(prepared, 1);
});

test("tabs keep a single selectable panel and support arrow/Home/End focus", () => {
  const panels = [{}, {}, {}];
  let focused;
  const tabs = panels.map((_, i) => {
    const attributes = new Map([["aria-controls", String(i)]]);
    if (i === 0) attributes.set("aria-selected", "true");
    const events = new Map();
    return {
      ownerDocument: { getElementById: (id) => panels[+id] },
      getAttribute: (key) => attributes.get(key),
      setAttribute: (key, val) => attributes.set(key, val),
      addEventListener: (key, fn) => events.set(key, fn),
      fire: (key) => events.get("keydown")({ key, preventDefault() {} }),
      focus: () => {
        focused = i;
      },
    };
  });
  mountTabs({ querySelectorAll: () => tabs });
  assert.deepEqual(
    panels.map((p) => p.hidden),
    [false, true, true],
  );
  assert.deepEqual(
    tabs.map((t) => t.tabIndex),
    [0, -1, -1],
  );
  tabs[0].fire("ArrowLeft");
  assert.deepEqual(
    panels.map((p) => p.hidden),
    [true, true, false],
  );
  assert.equal(focused, 2);
  tabs[2].fire("Home");
  assert.equal(tabs[0].getAttribute("aria-selected"), "true");
  assert.equal(focused, 0);
});

function control(properties = {}) {
  return Object.assign(new EventTarget(), properties);
}
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("listener output is session-local and stop clears it without restart", async () => {
  let current;
  class Local {
    processLocally = false;
    static async available() {
      return "available";
    }
    constructor() {
      current = this;
    }
    start() {
      this.started = true;
    }
    abort() {
      this.aborted = true;
    }
  }
  const start = control(),
    stop = control(),
    language = control({ value: "ar-SA" }),
    output = {},
    status = {};
  mountListening(
    { language, start, stop, output, status },
    { SpeechRecognition: Local },
  );
  start.dispatchEvent(new Event("click"));
  await settle();
  assert.equal(current.started, true);
  assert.equal(current.processLocally, true);
  current.onresult({
    results: [
      { isFinal: false, 0: { transcript: "draft" } },
      { isFinal: true, 0: { transcript: "شكراً" } },
    ],
  });
  assert.equal(output.textContent, "شكراً");
  const stale = current.onresult;
  stop.dispatchEvent(new Event("click"));
  stale({ results: [{ isFinal: true, 0: { transcript: "not shown" } }] });
  assert.equal(current.aborted, true);
  assert.equal(output.textContent, "");
});

test("keyboard switch navigation moves focus but never clicks captions", () => {
  const first = control(),
    second = control(),
    reject = control(),
    doc = control();
  const next = control(),
    toggle = control({ checked: true });
  const choices = {
    querySelectorAll: () => [first, second],
    children: [first, second],
    ownerDocument: doc,
    closest: () => null,
    contains: (target) => [first, second].includes(target),
  };
  doc.activeElement = next;
  let confirmed = 0;
  for (const button of [first, second, reject]) {
    button.focus = () => {
      doc.activeElement = button;
    };
    button.addEventListener("click", () => confirmed++);
  }
  mountSwitch({ toggle, next, choices, reject });
  next.dispatchEvent(new Event("click"));
  assert.equal(doc.activeElement, first);
  next.dispatchEvent(new Event("click"));
  assert.equal(doc.activeElement, second);
  assert.equal(confirmed, 0);
  second.dispatchEvent(new Event("click"));
  assert.equal(confirmed, 1);
});

test("native listener bridge does not call browser recognition or keep a transcript after stop", async () => {
  const actions = [];
  const start = control(),
    stop = control(),
    language = control({ value: "hi-IN" }),
    output = {},
    status = {};
  const browser = {
    webkit: {
      messageHandlers: {
        listenerSpeech: {
          async postMessage(message) {
            actions.push(message);
            if (message.action === "state")
              return { active: true, text: "नमस्ते" };
            return true;
          },
        },
      },
    },
    get SpeechRecognition() {
      throw Error("must not call browser fallback");
    },
  };
  mountListening({ language, start, stop, output, status }, browser);
  start.dispatchEvent(new Event("click"));
  await settle();
  assert.deepEqual(actions.slice(0, 2), [
    { action: "start", locale: "hi-IN" },
    { action: "state" },
  ]);
  assert.equal(output.textContent, "नमस्ते");
  stop.dispatchEvent(new Event("click"));
  assert.equal(output.textContent, "");
  assert.deepEqual(actions.at(-1), { action: "stop" });
});
