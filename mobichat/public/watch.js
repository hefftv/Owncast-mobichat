(function () {
  var root = document.documentElement;
  var chatFrame = document.getElementById("chat-frame");
  var videoFrame = document.getElementById("video-frame");

  // Keyboard UX (touch only): do NOT shrink the app while typing, and do
  // NOT let the page become a scrollport. iOS focus-zooms the Owncast
  // composer (13px text box) and the embed is height:100dvh inside a shorter
  // iframe — both leave a zoomed view and extra scroll after send.
  var composerFocused = false;
  var keyboardScroll = false;
  var idleLayout = null;
  var chatDoc = null;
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
    root.style.height = layout.appHeight + "px";
  }

  function clearTrimTimers() {
    while (trimTimers.length) {
      clearTimeout(trimTimers.pop());
    }
  }

  function resetScroll() {
    window.scrollTo(0, 0);
    root.scrollTop = 0;
    document.body.scrollTop = 0;
    try {
      var win = chatFrame && chatFrame.contentWindow;
      var doc = chatFrame && chatFrame.contentDocument;
      if (win) win.scrollTo(0, 0);
      if (doc) {
        doc.documentElement.scrollTop = 0;
        if (doc.body) doc.body.scrollTop = 0;
      }
    } catch (err) {
      // Cross-origin in local previews that don't serve real embeds.
    }
  }

  // WebKit can keep visualViewport.offsetTop after the keyboard hides even
  // when scrollY is already 0. Briefly re-enable layout scroll, snap to 0,
  // then the fixed shell pins the page again.
  function dropStuckPan(heightPx) {
    var body = document.body;
    body.style.position = "relative";
    root.style.height = heightPx + 1 + "px";
    window.scrollTo(0, 0);
    root.scrollTop = 0;
    body.scrollTop = 0;
    body.style.position = "";
    root.style.height = heightPx + "px";
    resetScroll();
  }

  function visuallyZoomed() {
    var vv = window.visualViewport;
    return !!(vv && vv.scale && Math.abs(vv.scale - 1) > 0.01);
  }

  function lockChatViewport(doc) {
    try {
      var meta = doc.querySelector('meta[name="viewport"]');
      if (!meta) return;
      var next =
        "width=device-width, initial-scale=1, maximum-scale=1, viewport-fit=cover";
      if (meta.getAttribute("content") !== next) meta.setAttribute("content", next);
    } catch (err) {
      // Cross-origin in local previews that don't serve real embeds.
    }
  }

  // Owncast's chat embed is height:100dvh, which is taller than this iframe
  // and becomes a leftover scrollport. Force it to the iframe box, and lift
  // the composer by the keyboard overlap without growing the document.
  function pinChatDocument() {
    if (!chatDoc || !chatDoc.documentElement) return;
    var style = chatDoc.getElementById("mobichat-frame-fit");
    if (!style) {
      style = chatDoc.createElement("style");
      style.id = "mobichat-frame-fit";
      (chatDoc.head || chatDoc.documentElement).appendChild(style);
    }
    var overlap = 0;
    var viewportApi = api();
    if (
      composerFocused &&
      usesMobileShell() &&
      chatFrame &&
      viewportApi &&
      viewportApi.keyboardOverlap &&
      window.visualViewport
    ) {
      overlap = viewportApi.keyboardOverlap(
        chatFrame.getBoundingClientRect().bottom,
        window.visualViewport,
      );
    }
    var next =
      "html,body{height:100%!important;max-height:100%!important;min-height:0!important;" +
      "overflow:hidden!important;margin:0!important}" +
      ".embed-container{height:100%!important;max-height:100%!important;min-height:0!important;" +
      "box-sizing:border-box!important;overflow:hidden!important;padding-bottom:" +
      overlap +
      "px!important}" +
      "[role=textbox],textarea,input{font-size:16px!important}";
    if (style.textContent !== next) style.textContent = next;
  }

  function visibleHeight(viewportApi) {
    if (viewportApi && viewportApi.settledAppHeight) {
      return viewportApi.settledAppHeight(
        window.innerHeight,
        window.visualViewport,
      );
    }
    var vv = window.visualViewport;
    if (vv && vv.height > 0) return Math.round(vv.height);
    return window.innerHeight;
  }

  function fit() {
    var viewportApi = api();
    if (!viewportApi) return;
    refreshClientMode();

    // Hold the pre-keyboard size while typing, and while iOS is focus-zoomed
    // (scale !== 1). A zoomed visual viewport is shorter and must not be saved.
    var zoomed = visuallyZoomed();
    var hold =
      !!idleLayout && ((usesMobileShell() && composerFocused) || zoomed);
    var height = hold ? idleLayout.appHeight : visibleHeight(viewportApi);
    var layout = viewportApi.resolveLayout({
      width: window.innerWidth,
      appHeight: height,
      hold: hold,
      previous: idleLayout,
    });
    if (!layout.held) idleLayout = layout;
    applyLayout(layout);

    // The parent shell never scrolls. iOS scroll-into-view on the composer
    // is what leaves the extra space after send.
    keyboardScroll = false;
    document.body.classList.remove("keyboard-open");
    pinChatDocument();
    window.scrollTo(0, 0);
    root.scrollTop = 0;
    document.body.scrollTop = 0;
    if (!composerFocused) resetScroll();
  }

  function scheduleTrimAfterKeyboard() {
    clearTrimTimers();
    function trim() {
      if (composerFocused) return;
      fit();
      if (visuallyZoomed()) return;
      if (idleLayout) dropStuckPan(idleLayout.appHeight);
    }
    trim();
    // iOS restores scroll after the keyboard animation, often past 350ms.
    [50, 150, 350, 700, 1100].forEach(function (ms) {
      trimTimers.push(setTimeout(trim, ms));
    });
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
    chatDoc = doc;
    armChatFocus(doc);
    lockChatViewport(doc);
    pinChatDocument();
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
    visualViewport.addEventListener("scroll", function () {
      if (composerFocused) return;
      fitAndNudge();
      if (visualViewport.offsetTop > 1 && idleLayout) {
        dropStuckPan(idleLayout.appHeight);
      }
    });
  }
})();
