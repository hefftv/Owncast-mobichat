/* Shared viewport / keyboard layout math for the stacked watch page.
 * Loaded by public/watch.js in the browser and by __tests__/keyboard-layout.test.js
 * under Node (CommonJS).
 *
 * Keyboard contract: never shrink the stacked layout while the soft keyboard
 * is up. Safari often reduces window.innerHeight when the keyboard opens; the
 * page must keep the last idle width/height/stage instead of remeasuring down.
 * Scroll may unlock so the composer can stay reachable — sizes do not change.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MobichatViewport = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var KEYBOARD_THRESHOLD = 140;

  /**
   * Mobile-shell UX (soft keyboard scroll while typing) is for touch-primary
   * clients. Desktop fine-pointer users keep a static stacked layout even if
   * they open /plugins/mobichat/ via the action button.
   *
   * Uses CSS media: (pointer: coarse) / (hover: none). Do not key only on
   * width — that conflates a narrow desktop window with a phone.
   */
  function detectClientMode(win) {
    var touchPrimary = false;
    var noHover = false;
    var narrow = false;
    if (win && typeof win.matchMedia === "function") {
      try {
        touchPrimary = !!win.matchMedia("(pointer: coarse)").matches;
        noHover = !!win.matchMedia("(hover: none)").matches;
        narrow = !!win.matchMedia("(max-width: 768px)").matches;
      } catch (err) {
        // Older engines without matchMedia queries.
      }
    }
    // Phones/tablets: coarse pointer and/or no hover. Fine+hover = desktop UX.
    var mobileShell = touchPrimary || noHover;
    return {
      touchPrimary: touchPrimary,
      noHover: noHover,
      narrow: narrow,
      mobileShell: mobileShell,
    };
  }

  function computeViewportFit(innerHeight, visualViewport, baselineHeight) {
    var vvHeight = visualViewport ? visualViewport.height : innerHeight;
    var offset = visualViewport ? visualViewport.offsetTop : 0;
    // Compare VV to the idle baseline when available. On iOS, innerHeight often
    // shrinks with the keyboard, so innerHeight - vvHeight can be ~0.
    var base =
      baselineHeight != null && baselineHeight > 0 ? baselineHeight : innerHeight;
    var keyboard = !!(
      visualViewport &&
      base - visualViewport.height > KEYBOARD_THRESHOLD
    );
    return {
      appHeight: innerHeight,
      visualHeight: vvHeight,
      appOffset: offset,
      keyboard: keyboard,
    };
  }

  function stageHeight(opts) {
    var width = opts.width;
    var appHeight = opts.appHeight;
    return Math.min((width * 9) / 16, appHeight * 0.52);
  }

  /**
   * Keep the last idle layout while the keyboard is open (or the caller is
   * holding layout during composer focus). Otherwise accept the new measure.
   */
  function resolveLayout(opts) {
    var previous = opts.previous || null;
    var hold = !!opts.hold;
    if (hold && previous) {
      return {
        width: previous.width,
        appHeight: previous.appHeight,
        stage: previous.stage,
        held: true,
      };
    }
    var width = opts.width;
    var appHeight = opts.appHeight;
    var stage = stageHeight({ width: width, appHeight: appHeight });
    return {
      width: width,
      appHeight: appHeight,
      stage: stage,
      held: false,
    };
  }

  return {
    KEYBOARD_THRESHOLD: KEYBOARD_THRESHOLD,
    detectClientMode: detectClientMode,
    computeViewportFit: computeViewportFit,
    stageHeight: stageHeight,
    resolveLayout: resolveLayout,
  };
});
