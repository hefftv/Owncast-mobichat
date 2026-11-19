// Inlined into the Owncast viewer. When Owncast is in its mobile layout
// (floating Chat button), open /plugins/mobichat/ instead of the modal.
// Follow Owncast's mobile UI chrome — do not re-check viewport width here.
// The watch page itself further splits touch vs fine-pointer UX
// (see public/viewport-fit.js detectClientMode).
// Owncast only hosts plugin HTTP under /plugins/<slug>/ — there is no
// supported way for a plugin to claim /stream/mobile/ on the Owncast process.
(function () {
  var STACKED = "/plugins/mobichat/";

  if (window.top !== window) return;
  if (location.pathname.indexOf("/plugins/mobichat") === 0) return;
  if (location.pathname.indexOf("/admin") === 0) return;

  function label(el) {
    return (el.textContent || "").replace(/\s+/g, " ").trim().toLowerCase();
  }

  function findButton() {
    var byClass = document.querySelector(
      '[class*="floatingMobileChatModalButton"]',
    );
    if (byClass) return byClass;

    var buttons = document.querySelectorAll("button");
    var fallback = null;
    for (var i = 0; i < buttons.length; i++) {
      var el = buttons[i];
      if (el.getAttribute("data-mobichat") === "skip") continue;
      var style = window.getComputedStyle(el);
      if (style.position !== "fixed") continue;
      var rect = el.getBoundingClientRect();
      var chatSized =
        rect.width >= 72 &&
        rect.width <= 160 &&
        rect.height >= 28 &&
        rect.height <= 64;
      var nearBottom =
        rect.bottom >= window.innerHeight - 90 &&
        rect.top > window.innerHeight * 0.45;
      var nearRight = rect.right >= window.innerWidth - 48;
      if (!chatSized || !nearBottom || !nearRight) continue;
      if (label(el) === "chat") return el;
      fallback = el;
    }
    return fallback;
  }

  function openStacked(event) {
    if (event.button != null && event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    // React/Ant listeners sit on the same button. stopPropagation alone
    // does not cancel those; stopImmediatePropagation does.
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();
    window.location.href = STACKED;
  }

  function arm(button) {
    if (button.getAttribute("data-mobichat") === "armed") return;
    button.setAttribute("data-mobichat", "armed");
    button.setAttribute("title", "Open chat under the video");
    button.addEventListener("pointerdown", openStacked, true);
    button.addEventListener("click", openStacked, true);
  }

  var scheduled = false;
  function sync() {
    scheduled = false;
    // Owncast only mounts the floating Chat control in its mobile layout.
    // That is the signal that the mobile version is active — not a width check.
    var button = findButton();
    if (button) arm(button);
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(sync);
  }

  if (document.body) {
    new MutationObserver(schedule).observe(document.body, {
      childList: true,
      subtree: true,
    });
  }
  window.addEventListener("resize", schedule);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", schedule);
  } else {
    schedule();
  }
})();
