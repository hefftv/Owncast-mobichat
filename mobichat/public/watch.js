(function () {
  var root = document.documentElement;
  var chatFrame = document.getElementById("chat-frame");
  var videoFrame = document.getElementById("video-frame");

  // Keyboard UX (touch only): do NOT shrink/reflow the app. Safari often
  // reduces window.innerHeight when the soft keyboard opens; we keep the last
  // idle layout sizes and only unlock page scroll so the composer can stay in
  // view. On blur/close, lock scroll again and remeasure once the keyboard
  // has fully settled (Safari often restores a scroll offset mid-animation).
  var composerFocused = false;
  var keyboardScroll = false;
  var keyboardWasOpen = false;
  var idleLayout = null;
  var trimTimers = [];
  var chatFocusArmed = false;
  var chatUserActivated = false;
  var clientMode = { mobileShell: false, touchPrimary: false };

  function api() {
    return window.MobichatViewport;
  }

  function refreshClientMode() {
    var viewportApi = api();
    clientMode = viewportApi
      ? viewportApi.detectClientMode(window)
      : { mobileShell: false, touchPrimary: false, noHover: false, narrow: false };
    document.body.classList.toggle("touch-client", !!clientMode.mobileShell);
    document.body.classList.toggle("pointer-client", !clientMode.mobileShell);
    root.dataset.client = clientMode.mobileShell ? "touch" : "pointer";
    return clientMode;
  }

  function usesMobileShell() {
    return !!clientMode.mobileShell;
  }

  function isComposerTarget(el) {
    if (!el || !el.tagName) return false;
    var tag = el.tagName.toLowerCase();
    if (tag === "textarea") return true;
    if (tag === "input") {
      var type = (el.getAttribute("type") || "text").toLowerCase();
      return (
        type === "text" ||
        type === "search" ||
        type === "email" ||
        type === "url" ||
        type === "tel" ||
        type === ""
      );
    }
    if (el.isContentEditable) return true;
    if (el.getAttribute && el.getAttribute("role") === "textbox") return true;
    return false;
  }

  function applyLayout(layout) {
    root.style.setProperty("--layout-width", layout.width + "px");
    root.style.setProperty("--app-height", layout.appHeight + "px");
    root.style.setProperty("--stage-height", layout.stage + "px");
  }

  function clearTrimTimers() {
    while (trimTimers.length) {
      clearTimeout(trimTimers.pop());
    }
  }

  function readViewport() {
    var viewportApi = api();
    var measuredWidth = window.innerWidth;
    var measuredHeight = window.innerHeight;
    var baseline = idleLayout ? idleLayout.appHeight : measuredHeight;
    var next = viewportApi
      ? viewportApi.computeViewportFit(
          measuredHeight,
          window.visualViewport,
          baseline,
        )
      : {
          appHeight: measuredHeight,
          keyboard: false,
        };
    return {
      width: measuredWidth,
      height: measuredHeight,
      keyboard: !!next.keyboard,
      viewportApi: viewportApi,
    };
  }

  // After the keyboard closes, Safari often leaves a scrolled layout viewport
  // (black gap). Force scroll to top and remeasure to the settled size.
  function trimAfterKeyboard() {
    if (composerFocused) return;
    var view = readViewport();
    if (view.keyboard) return;

    keyboardScroll = false;
    document.body.classList.remove("keyboard-open");
    window.scrollTo(0, 0);

    if (!view.viewportApi) return;
    var layout = view.viewportApi.resolveLayout({
      width: view.width,
      appHeight: view.height,
      hold: false,
      previous: null,
    });
    idleLayout = layout;
    applyLayout(layout);
    window.scrollTo(0, 0);
  }

  function scheduleTrimAfterKeyboard() {
    clearTrimTimers();
    trimAfterKeyboard();
    // iOS finishes keyboard + scroll restoration after blur; retry a few times.
    [50, 150, 350].forEach(function (ms) {
      trimTimers.push(setTimeout(trimAfterKeyboard, ms));
    });
  }

  function fit() {
    var viewportApi = api();
    if (!viewportApi) return;
    refreshClientMode();

    var view = readViewport();

    // Hold sizes whenever the composer is focused or the keyboard is open.
    // Do not remeasure down to Safari's shrunk innerHeight.
    var hold =
      usesMobileShell() && (composerFocused || view.keyboard);
    var layout = viewportApi.resolveLayout({
      width: view.width,
      appHeight: view.height,
      hold: hold,
      previous: idleLayout,
    });
    if (!layout.held) idleLayout = layout;
    applyLayout(layout);

    // Unlock scroll on focus (touch shell) so the composer can be reached
    // without changing layout size.
    var wantScroll = usesMobileShell() && composerFocused;
    if (wantScroll !== keyboardScroll) {
      keyboardScroll = wantScroll;
      document.body.classList.toggle("keyboard-open", keyboardScroll);
      if (!keyboardScroll) window.scrollTo(0, 0);
    }

    // Keyboard just closed (blur or VV resize): trim leftover scroll gap.
    if (keyboardWasOpen && !view.keyboard && !composerFocused) {
      scheduleTrimAfterKeyboard();
    }
    keyboardWasOpen = view.keyboard;
  }

  function armChatFocus(doc) {
    if (!doc || chatFocusArmed) return;
    chatFocusArmed = true;
    doc.addEventListener(
      "pointerdown",
      function () {
        chatUserActivated = true;
      },
      true,
    );
    doc.addEventListener(
      "touchstart",
      function () {
        chatUserActivated = true;
      },
      true,
    );
    doc.addEventListener(
      "focusin",
      function (event) {
        if (!usesMobileShell()) return;
        if (!chatUserActivated) return;
        if (!isComposerTarget(event.target)) return;
        clearTrimTimers();
        composerFocused = true;
        fit();
      },
      true,
    );
    doc.addEventListener(
      "focusout",
      function () {
        setTimeout(function () {
          try {
            if (!isComposerTarget(doc.activeElement)) {
              composerFocused = false;
              fit();
              scheduleTrimAfterKeyboard();
            }
          } catch (err) {
            composerFocused = false;
            fit();
            scheduleTrimAfterKeyboard();
          }
        }, 60);
      },
      true,
    );
  }

  // Same-origin chat iframe: preview https image links under messages.
  var IMAGE_RE =
    /^https:\/\/[^\s<>"']+\.(?:gif|png|jpe?g|webp)(?:\?[^\s<>"']*)?$/i;

  function enhanceChatDoc(doc) {
    if (!doc) return;
    armChatFocus(doc);
    if (doc.getElementById("mobichat-preview-style")) return;

    var style = doc.createElement("style");
    style.id = "mobichat-preview-style";
    style.textContent =
      ".mobichat-preview{display:block;max-width:min(100%,280px);max-height:180px;" +
      "margin:4px 0 2px;border-radius:6px;cursor:zoom-in}" +
      ".mobichat-lightbox{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.85);" +
      "display:flex;align-items:center;justify-content:center;padding:16px}" +
      ".mobichat-lightbox img{max-width:100%;max-height:100%;border-radius:8px}" +
      ".mobichat-lightbox button{position:absolute;top:12px;right:12px;border:0;" +
      "border-radius:999px;padding:8px 12px;background:#fff;color:#111;font:600 13px system-ui}";
    (doc.head || doc.documentElement).appendChild(style);

    function openLightbox(src) {
      var box = doc.createElement("div");
      box.className = "mobichat-lightbox";
      box.setAttribute("role", "dialog");
      var img = doc.createElement("img");
      img.src = src;
      img.alt = "";
      var close = doc.createElement("button");
      close.type = "button";
      close.textContent = "Close";
      function dismiss() {
        box.remove();
        doc.removeEventListener("keydown", onKey);
      }
      function onKey(event) {
        if (event.key === "Escape") dismiss();
      }
      close.addEventListener("click", dismiss);
      box.addEventListener("click", function (event) {
        if (event.target === box) dismiss();
      });
      doc.addEventListener("keydown", onKey);
      box.appendChild(img);
      box.appendChild(close);
      doc.body.appendChild(box);
    }

    function decorate(rootNode) {
      var links = rootNode.querySelectorAll
        ? rootNode.querySelectorAll("a[href]")
        : [];
      links.forEach(function (anchor) {
        if (anchor.dataset.mobichatPreview === "1") return;
        var href = anchor.getAttribute("href") || "";
        if (!IMAGE_RE.test(href)) return;
        anchor.dataset.mobichatPreview = "1";
        var img = doc.createElement("img");
        img.className = "mobichat-preview";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        img.alt = "";
        img.src = href;
        img.addEventListener("click", function (event) {
          event.preventDefault();
          openLightbox(href);
        });
        img.addEventListener("error", function () {
          img.remove();
        });
        anchor.insertAdjacentElement("afterend", img);
      });
    }

    decorate(doc);
    if (doc.body) {
      var observer = new MutationObserver(function (mutations) {
        mutations.forEach(function (mutation) {
          mutation.addedNodes.forEach(function (node) {
            if (node.nodeType === 1) decorate(node);
          });
        });
      });
      observer.observe(doc.body, { childList: true, subtree: true });
    }
  }

  function tryEnhanceChat() {
    try {
      var doc = chatFrame.contentDocument;
      if (doc && doc.readyState !== "loading") enhanceChatDoc(doc);
    } catch (err) {
      // Cross-origin in local previews that don't serve real embeds.
    }
  }

  // Owncast swaps /embed/video between OfflineEmbed and onlineContainer when
  // the stream starts/stops. Those trees are different — online needs flex
  // + height:0 player tricks; offline must NOT get those or it collapses.
  var videoFillMode = "";
  var videoObserver = null;

  var SHELL_CSS =
    "html,body,#__next,.video-embed{margin:0!important;height:100%!important;" +
    "max-height:100%!important;min-height:0!important;" +
    "overflow:hidden!important;background:#000;box-sizing:border-box!important}";

  // Stretch the shell + player box, but do NOT absolute-position Owncast's
  // player chrome / control bar (broad [class*='container'] rules smashed
  // Video.js hit targets after resize).
  var ONLINE_CSS =
    SHELL_CSS +
    "[class*='onlineContainer']{height:100%!important;max-height:100%!important;" +
    "min-height:0!important;display:flex!important;flex-direction:column!important;" +
    "box-sizing:border-box!important;overflow:hidden!important}" +
    "[class*='onlineContainer']>#player,#player{" +
    "flex:1 1 0!important;width:100%!important;height:0!important;" +
    "min-height:0!important;max-height:none!important;aspect-ratio:auto!important;" +
    "position:relative!important;overflow:hidden!important}" +
    "[class*='onlineContainer']>[class*='statusbar']," +
    "[class*='onlineContainer']>[class*='Statusbar']{" +
    "flex:0 0 auto!important;flex-shrink:0!important;height:auto!important;" +
    "max-height:none!important}" +
    "#player .video-js{" +
    "position:absolute!important;inset:0!important;width:100%!important;" +
    "height:100%!important;max-height:none!important;min-height:0!important;" +
    "aspect-ratio:auto!important}" +
    "#player .video-js .vjs-tech,#player video{" +
    "position:absolute!important;inset:0!important;width:100%!important;" +
    "height:100%!important;max-height:none!important;min-height:0!important;" +
    "object-fit:contain!important}" +
    "#player .vjs-control-bar,#player .vjs-big-play-button," +
    "#player .vjs-loading-spinner,#player .vjs-error-display," +
    "#player .vjs-modal-dialog,#player .vjs-text-track-display{" +
    "z-index:2!important;pointer-events:auto!important}" +
    "#player .vjs-control-bar{position:absolute!important;left:0!important;" +
    "right:0!important;bottom:0!important;width:auto!important;height:auto!important;" +
    "inset:auto 0 0 0!important}";

  var OFFLINE_CSS =
    SHELL_CSS +
    "[class*='offlineContainer']{height:100%!important;max-height:100%!important;" +
    "width:100%!important;max-width:100%!important;min-height:0!important;" +
    "padding:12px!important;box-sizing:border-box!important}";

  function enhanceVideoDoc(doc) {
    if (!doc) return;
    var online = !!doc.querySelector("[class*='onlineContainer']");
    var offline = !!doc.querySelector("[class*='offlineContainer']");
    var mode = online ? "online" : offline ? "offline" : "shell";
    if (mode === videoFillMode && doc.getElementById("mobichat-video-fill")) {
      return;
    }
    videoFillMode = mode;

    var style = doc.getElementById("mobichat-video-fill");
    if (!style) {
      style = doc.createElement("style");
      style.id = "mobichat-video-fill";
      (doc.head || doc.documentElement).appendChild(style);
    }
    style.textContent =
      mode === "online" ? ONLINE_CSS : mode === "offline" ? OFFLINE_CSS : SHELL_CSS;

    if (!videoObserver && doc.body) {
      videoObserver = new MutationObserver(function () {
        var nextOnline = !!doc.querySelector("[class*='onlineContainer']");
        var nextOffline = !!doc.querySelector("[class*='offlineContainer']");
        var nextMode = nextOnline ? "online" : nextOffline ? "offline" : "shell";
        if (nextMode === videoFillMode && doc.getElementById("mobichat-video-fill")) {
          return;
        }
        enhanceVideoDoc(doc);
      });
      videoObserver.observe(doc.body, { childList: true, subtree: true });
    }
  }

  function disconnectVideoObserver() {
    if (videoObserver) {
      try {
        videoObserver.disconnect();
      } catch (err) {
        // Document may already be gone on iframe teardown.
      }
      videoObserver = null;
    }
  }

  function tryEnhanceVideo() {
    try {
      var doc = videoFrame && videoFrame.contentDocument;
      if (doc && doc.readyState !== "loading") enhanceVideoDoc(doc);
    } catch (err) {
      // Cross-origin in local previews that don't serve real embeds.
    }
  }

  // Safari can leave a stale hit-test layer on the iframe after the stage
  // box changes size; a tiny compositing nudge restores control taps.
  var nudgeTimer = null;
  function nudgeVideoHitTarget() {
    if (!videoFrame) return;
    if (nudgeTimer) clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(function () {
      nudgeTimer = null;
      videoFrame.style.webkitTransform = "translateZ(0)";
      videoFrame.style.transform = "translateZ(0)";
      requestAnimationFrame(function () {
        videoFrame.style.webkitTransform = "";
        videoFrame.style.transform = "";
        try {
          var doc = videoFrame.contentDocument;
          var win = videoFrame.contentWindow;
          if (win) {
            win.dispatchEvent(new Event("resize"));
          }
          // Video.js listens for player dimension changes.
          var vjs = doc && doc.querySelector(".video-js");
          if (vjs && typeof win !== "undefined") {
            var players = win.videojs && win.videojs.getPlayers && win.videojs.getPlayers();
            if (players) {
              Object.keys(players).forEach(function (id) {
                var p = players[id];
                if (p && typeof p.trigger === "function") p.trigger("resize");
              });
            }
          }
        } catch (err) {
          // Cross-origin or player not ready.
        }
      });
    }, 50);
  }

  var lastFitKey = "";
  function fitAndNudge() {
    var before = idleLayout
      ? idleLayout.width + "x" + idleLayout.appHeight + ":" + idleLayout.stage
      : "";
    fit();
    var after = idleLayout
      ? idleLayout.width + "x" + idleLayout.appHeight + ":" + idleLayout.stage
      : "";
    var key = after + ":" + (keyboardScroll ? "1" : "0");
    if (key !== lastFitKey) {
      lastFitKey = key;
      if (!keyboardScroll) window.scrollTo(0, 0);
      // Only nudge the player when the laid-out stage size actually changed.
      if (before !== after) nudgeVideoHitTarget();
    }
  }

  chatFrame.addEventListener("load", function () {
    chatFocusArmed = false;
    tryEnhanceChat();
  });
  if (videoFrame) {
    videoFrame.addEventListener("load", function () {
      disconnectVideoObserver();
      videoFillMode = "";
      tryEnhanceVideo();
      nudgeVideoHitTarget();
    });
  }
  setInterval(function () {
    tryEnhanceChat();
    tryEnhanceVideo();
  }, 1000);

  window.scrollTo(0, 0);
  fitAndNudge();
  window.addEventListener("resize", fitAndNudge);
  if (window.visualViewport) {
    visualViewport.addEventListener("resize", fitAndNudge);
  }
})();
