/**
 * Keyboard layout contract:
 * - Idle: stage is 16:9-capped; chat fills the rest.
 * - While composing / keyboard open: keep the last idle width, app height, and
 *   stage — never remeasure down to Safari's shrunk innerHeight.
 */
const assert = require("assert");
const {
  KEYBOARD_THRESHOLD,
  detectClientMode,
  computeViewportFit,
  settledAppHeight,
  keyboardOverlap,
  stageHeight,
  resolveLayout,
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

scenario("detects keyboard from visualViewport vs idle baseline", () => {
  const closed = computeViewportFit(PORTRAIT.innerHeight, {
    height: PORTRAIT.innerHeight,
    offsetTop: 0,
  });
  assert.strictEqual(closed.keyboard, false);

  // iOS often shrinks innerHeight with the keyboard. Detection must use the
  // idle baseline, not the already-shrunk innerHeight.
  const shrunkInner = 520;
  const open = computeViewportFit(
    shrunkInner,
    { height: shrunkInner, offsetTop: 0 },
    PORTRAIT.innerHeight,
  );
  assert.strictEqual(open.keyboard, true);
  assert.strictEqual(open.visualHeight, shrunkInner);
});

scenario("without keyboard, portrait stage stays near 16:9 cap", () => {
  const fit = computeViewportFit(PORTRAIT.innerHeight, {
    height: PORTRAIT.innerHeight,
    offsetTop: 0,
  });
  const stage = stageHeight({
    width: PORTRAIT.width,
    appHeight: fit.appHeight,
  });
  const expected = Math.min(
    (PORTRAIT.width * 9) / 16,
    PORTRAIT.innerHeight * 0.52,
  );
  assert.ok(Math.abs(stage - expected) < 0.01);
});

scenario("resolveLayout holds idle sizes while keyboard/focus hold is on", () => {
  const idle = resolveLayout({
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight,
    hold: false,
    previous: null,
  });
  assert.strictEqual(idle.held, false);
  assert.strictEqual(idle.appHeight, PORTRAIT.innerHeight);

  const held = resolveLayout({
    width: PORTRAIT.width,
    appHeight: 520, // Safari shrunk innerHeight
    hold: true,
    previous: idle,
  });
  assert.strictEqual(held.held, true);
  assert.strictEqual(held.appHeight, idle.appHeight, "app must not shrink");
  assert.strictEqual(held.stage, idle.stage, "stage must not shrink");
  assert.strictEqual(held.width, idle.width);
});

scenario("resolveLayout remeasures after hold ends", () => {
  const idle = resolveLayout({
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight,
    hold: false,
    previous: null,
  });
  const after = resolveLayout({
    width: LANDSCAPE.width,
    appHeight: LANDSCAPE.innerHeight,
    hold: false,
    previous: idle,
  });
  assert.strictEqual(after.held, false);
  assert.strictEqual(after.width, LANDSCAPE.width);
  assert.strictEqual(after.appHeight, LANDSCAPE.innerHeight);
});

scenario("settled height follows the visual viewport, not stale innerHeight", () => {
  assert.strictEqual(settledAppHeight(844, null), 844);
  // iOS often leaves innerHeight keyboard-short after dismiss.
  assert.strictEqual(
    settledAppHeight(520, { height: 844, offsetTop: 0, scale: 1 }),
    844,
  );
  // A stuck layout viewport taller than the screen must not be kept.
  assert.strictEqual(
    settledAppHeight(1100, { height: 844, offsetTop: 80, scale: 1 }),
    844,
  );
  // Focus-zoom must not be stored as the shell height.
  assert.strictEqual(
    settledAppHeight(844, { height: 700, offsetTop: 0, scale: 1.2 }),
    844,
  );
});

scenario("keyboard overlap is the iframe area under the visual viewport", () => {
  assert.strictEqual(keyboardOverlap(800, null), 0);
  assert.strictEqual(
    keyboardOverlap(800, { height: 500, offsetTop: 0, scale: 1 }),
    300,
  );
  assert.strictEqual(
    keyboardOverlap(400, { height: 700, offsetTop: 0, scale: 1 }),
    0,
  );
  assert.strictEqual(
    keyboardOverlap(800, { height: 400, offsetTop: 0, scale: 1.3 }),
    0,
  );
});

scenario("trim after keyboard forces a fresh idle measure", () => {
  const held = resolveLayout({
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight,
    hold: false,
    previous: null,
  });
  // Simulate post-keyboard settle at a slightly different height.
  const trimmed = resolveLayout({
    width: PORTRAIT.width,
    appHeight: PORTRAIT.innerHeight - 24,
    hold: false,
    previous: null,
  });
  assert.strictEqual(trimmed.held, false);
  assert.strictEqual(trimmed.appHeight, PORTRAIT.innerHeight - 24);
  assert.notStrictEqual(trimmed.appHeight, held.appHeight);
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

scenario("KEYBOARD_THRESHOLD stays usable", () => {
  assert.ok(KEYBOARD_THRESHOLD > 50);
});

if (!process.exitCode) {
  console.log("keyboard-layout: all scenarios passed");
}
