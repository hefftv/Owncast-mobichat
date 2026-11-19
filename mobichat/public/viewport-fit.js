/* Shared viewport / keyboard layout math for the stacked watch page.
 * Loaded by public/watch.js in the browser and by __tests__/keyboard-layout.test.js
 * under Node (CommonJS).
 *
 * 0.1.5a Twitch-like model: when composing, keep the pre-keyboard stage height
 * (stream may scroll partially off-screen) instead of shrinking the player.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.MobichatViewport = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var MIN_CHAT_WITH_KEYBOARD = 160;
  var KEYBOARD_THRESHOLD = 140;

  /**
   * Mobile-shell UX (soft keyboard scroll + pause-while-typing) is for
   * touch-primary clients. Desktop fine-pointer users keep a static stacked
   * layout even if they open /plugins/mobichat/ via the action button.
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

  function computeViewportFit(innerHeight, visualViewport) {
    var vvHeight = visualViewport ? visualViewport.height : innerHeight;
    var offset = visualViewport ? visualViewport.offsetTop : 0;
    var keyboard = !!(
      visualViewport &&
      innerHeight - visualViewport.height > KEYBOARD_THRESHOLD
    );
    return {
      // Idle layout uses the layout viewport; vv height is for pin/scroll only.
      appHeight: innerHeight,
      visualHeight: vvHeight,
      appOffset: offset,
      keyboard: keyboard,
    };
  }

  function stageHeight(opts) {
    var width = opts.width;
    var appHeight = opts.appHeight;
    if (opts.composing && opts.lockedStage != null) {
      return Math.max(0, opts.lockedStage);
    }
    return Math.min((width * 9) / 16, appHeight * 0.52);
  }

  function chatPaneHeight(opts) {
    var stage = stageHeight(opts);
    if (opts.composing) {
      // Twitch-like: chat pane is at least the visual viewport (or min),
      // so the page can scroll the stream off the top while the composer stays.
      var visual = opts.visualHeight != null ? opts.visualHeight : opts.appHeight;
      return Math.max(MIN_CHAT_WITH_KEYBOARD, visual);
    }
    return Math.max(0, opts.appHeight - stage);
  }

  function documentHeight(opts) {
    return stageHeight(opts) + chatPaneHeight(opts);
  }

  return {
    KEYBOARD_THRESHOLD: KEYBOARD_THRESHOLD,
    MIN_CHAT_WITH_KEYBOARD: MIN_CHAT_WITH_KEYBOARD,
    detectClientMode: detectClientMode,
    computeViewportFit: computeViewportFit,
    stageHeight: stageHeight,
    chatPaneHeight: chatPaneHeight,
    documentHeight: documentHeight,
  };
});
