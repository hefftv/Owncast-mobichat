/**
 * 0.1.5a Twitch-like keyboard contract:
 * - Idle: stage is 16:9-capped; chat fills the rest.
 * - Composing: stage stays at locked pre-keyboard height (may scroll off-top);
 *   chat pane is at least the visual viewport / min height so the composer can sit
 *   on the visual-viewport bottom edge.
 */
const assert = require("assert");
const {
  KEYBOARD_THRESHOLD,
  MIN_CHAT_WITH_KEYBOARD,
  detectClientMode,
  computeViewportFit,
  stageHeight,
  chatPaneHeight,
  documentHeight,
} = require("../public/viewport-fit.js");

function fakeMatchMedia(map) {
  return {
    matchMedia(query) {
      return { matches: !!map[query] };
    },
  };
}

function scenario(name, run) {
  try {
    run();
    console.log("ok - " + name);
  } catch (err) {
    console.error("not ok - " + name);
    console.error(err && err.stack ? err.stack : err);
    process.exitCode = 1;
  }
}

const PORTRAIT = { width: 390, innerHeight: 844 };
const LANDSCAPE = { width: 844, innerHeight: 390 };

scenario("detects keyboard from visualViewport shrink", () => {
  const closed = computeViewportFit(PORTRAIT.innerHeight, {
    height: PORTRAIT.innerHeight,
    offsetTop: 0,
  });
  assert.strictEqual(closed.keyboard, false);
  assert.strictEqual(closed.appHeight, PORTRAIT.innerHeight);

  const open = computeViewportFit(PORTRAIT.innerHeight, {
    height: PORTRAIT.innerHeight - KEYBOARD_THRESHOLD - 20,
    offsetTop: 0,
  });
  assert.strictEqual(open.keyboard, true);
  // Layout height stays on the layout viewport; vv is for pin/scroll.
  assert.strictEqual(open.appHeight, PORTRAIT.innerHeight);
  assert.strictEqual(
    open.visualHeight,
    PORTRAIT.innerHeight - KEYBOARD_THRESHOLD - 20,
  );
});

scenario("without keyboard, portrait stage stays near 16:9 cap", () => {
  const fit = computeViewportFit(PORTRAIT.innerHeight, {
    height: PORTRAIT.innerHeight,
    offsetTop: 0,
  });
  const stage = stageHeight({
    width: PORTRAIT.width,
    appHeight: fit.appHeight,
    composing: false,
  });
  const expected = Math.min((PORTRAIT.width * 9) / 16, PORTRAIT.innerHeight * 0.52);
  assert.ok(Math.abs(stage - expected) < 0.01);
  assert.ok(
    chatPaneHeight({
      width: PORTRAIT.width,
      appHeight: fit.appHeight,
      composing: false,
    }) > MIN_CHAT_WITH_KEYBOARD,
  );
});

scenario("portrait composing keeps locked stage and usable chat", () => {
  const idleStage = stageHeight({
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight,
    composing: false,
  });
  const visualHeight = 520;
  const opts = {
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight,
    visualHeight,
    composing: true,
    lockedStage: idleStage,
  };
  const stage = stageHeight(opts);
  const chat = chatPaneHeight(opts);
  assert.strictEqual(stage, idleStage, "stage must not shrink while composing");
  assert.ok(
    chat >= MIN_CHAT_WITH_KEYBOARD,
    `chat ${chat} < min ${MIN_CHAT_WITH_KEYBOARD}`,
  );
  assert.ok(chat >= visualHeight, "chat pane should cover the visual viewport");
  assert.ok(
    documentHeight(opts) > visualHeight,
    "document must exceed the visual viewport so the stream can scroll off-top",
  );
});

scenario("landscape composing keeps locked stage (Twitch off-top)", () => {
  const idleStage = stageHeight({
    width: LANDSCAPE.width,
    appHeight: LANDSCAPE.innerHeight,
    composing: false,
  });
  const visualHeight = 180;
  const opts = {
    width: LANDSCAPE.width,
    appHeight: LANDSCAPE.innerHeight,
    visualHeight,
    composing: true,
    lockedStage: idleStage,
  };
  assert.strictEqual(stageHeight(opts), idleStage);
  const chat = chatPaneHeight(opts);
  assert.ok(chat >= MIN_CHAT_WITH_KEYBOARD);
  assert.ok(chat >= visualHeight);
  assert.ok(
    documentHeight(opts) > visualHeight,
    "document must exceed the visual viewport so the stream can scroll off-top",
  );
});

scenario("detectClientMode: coarse pointer is mobile shell", () => {
  const mode = detectClientMode(
    fakeMatchMedia({
      "(pointer: coarse)": true,
      "(hover: none)": true,
      "(max-width: 768px)": true,
    }),
  );
  assert.strictEqual(mode.mobileShell, true);
  assert.strictEqual(mode.touchPrimary, true);
});

scenario("detectClientMode: fine pointer + hover is desktop shell", () => {
  const mode = detectClientMode(
    fakeMatchMedia({
      "(pointer: coarse)": false,
      "(hover: none)": false,
      "(max-width: 768px)": true,
    }),
  );
  assert.strictEqual(mode.mobileShell, false);
  assert.strictEqual(mode.narrow, true);
});

scenario("width lock leaves stage math unchanged when width is fixed", () => {
  const lockedWidth = PORTRAIT.width;
  const a = stageHeight({
    width: lockedWidth,
    appHeight: PORTRAIT.innerHeight,
    composing: false,
  });
  const b = stageHeight({
    width: lockedWidth,
    appHeight: PORTRAIT.innerHeight,
    composing: true,
    lockedStage: a,
  });
  assert.strictEqual(a, b);
});

if (!process.exitCode) {
  console.log("keyboard-layout: all scenarios passed");
}
