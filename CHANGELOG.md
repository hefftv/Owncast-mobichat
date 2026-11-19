# Changelog

All notable releases of the `mobichat` Owncast plugin.

## [0.1.5a] — unreleased (local)

Local long-lived build (cache-bust `?v=0.1.5a`); package SemVer stays **0.1.5** until a catalog tag.

- Safari: drop legacy `allowfullscreen` (Permissions Policy `allow` only); remove `transform` offset so iframe player controls receive taps
- Twitch-like keyboard: lock layout width + stage height, allow page scroll so the stream can sit partially off-screen, pin the chat composer to the visual-viewport bottom
- Pause the embed while the chat composer is focused; resume on blur
- Touch-aware shell: soft-keyboard / pause-while-typing only for `(pointer: coarse)` / `(hover: none)` clients; fine-pointer desktop keeps a static stacked layout
- Scroll-to-composer is focus-only (not on load) so Safari idle chrome no longer pins the page to the bottom and blocks player taps
- Keep Video.js control bar / big-play hittable after resize (stop absolute-stretching Owncast player chrome; nudge iframe hit-testing)
- Keyboard: keep the idle stacked layout while typing (Safari shrinks `innerHeight`); unlock scroll only — no app shrink, no scroll-pin
- Stop iOS focus-zoom on the chat composer (13px text box) and stop the embed's `100dvh` height from leaving a scrollport inside the chat iframe after send

## [0.1.5] — 2026-11-18

- Keep stream above chat (the short-lived 0.1.4 dock-under-chat experiment was never tagged for the catalog)
- Drop the who's-here bar from the watch page (public `/api/users` + SSE stay for a later UI)
- Fix live `/embed/video` fill inside the stage height chain; use separate online vs offline CSS so going live / offline no longer collapses the player
- Keep a scrollable chat pane when the mobile keyboard opens (portrait and landscape); cover with `npm run test:layout`

## [0.1.4] — 2026-11-18 (unreleased)

- Docked the stream under chat and replaced who's-here with a player chrome bar — superseded by 0.1.5 before a `v0.1.4` tag

## [0.1.3] — 2026-11-18

- Fix live `/embed/video` on Safari: stage uses a pixel height and Owncast's `100vh` player rules are remapped to the iframe so the stream fills the stage (offline already worked)

## [0.1.2] — 2026-11-18

- Fix Safari mobile layout so the stream stays on-screen (fixed visual-viewport shell; no translateY offset)
- Stage sizing uses container width + `aspect-ratio` instead of `100vw`

## [0.1.1] — 2026-11-18

- Keep ChatClient secrets (ids, IPs, user-agents) off the public `/api/users` response
- Lean `.ocpkg` allowlist check so docs/examples/skills never ship in the package
- Repo now vendors plugin-sdk author docs + examples (not packaged)

## [0.1.0] — 2026-11-18

First public release candidate for the Owncast plugin catalog.

- Stacked mobile watch page at `/plugins/mobichat/` (video on top, chat open underneath)
- Handoff from Owncast's mobile Chat button (follows Owncast mobile UI, not a separate width check)
- Who's-here list with moderator badges (API + SSE)
- HTTPS image/GIF link previews inside the chat embed
- Denser chat spacing via injected styles
- Full-bleed 16:9 stage sizing for phones and tablets
- Catalog assets: `icon.png`, `INSTRUCTIONS.md`, SemVer `0.1.0`

Requires Owncast **0.3.0+**.
