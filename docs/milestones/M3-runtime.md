# M3. Runtime v1

**Goal.** The extension darkens ordinary pages (linked and inline style sheets in the document)
with no light frame, can be switched off per site, and is good enough for the owner to start using
on simple sites. This is the first dogfood build.

**Read first.** `docs/RUNTIME.md` sections 1 to 6, 8 and 14, `docs/ARCHITECTURE.md` sections 4, 5
and 7, `docs/TESTING.md` sections 9 and 10, `docs/PITFALLS.md` P12, P15 to P18, P23, P31, P33 and
P43, `research/spike/extension-mechanics/`.

**Branches.** `feature/m3-engine-start` (gate, curtain, base), `feature/m3-sheets` (reconcile),
`feature/m3-toggle` (settings, registration, popup).

## In scope

Document root only. Same-origin and CORS readable sheets. Settings: `enabled`, `sites` with mode
`off`, list mode `off-list`. A minimal popup.

## Not in scope (M4)

Shadow roots, hook script, CSS-in-JS, cross-origin sheets without CORS (they are counted as
`failed` and shown as "degraded"), inline styles, attributes, frames beyond "runs in each frame".

## Tasks

1. **Engine entry** as an isolated world content script at `document_start`, all frames, registered
   at runtime by the service worker (ARCHITECTURE.md section 4). Check the built file size against
   the budget (pitfall P23).
2. **Bail-outs** (RUNTIME.md section 2), including the Chrome flag detection on the root.
3. **Curtain** (section 3): on until the gate opens, on while a sheet is pending, hard cap
   1500 ms. Once removed it may come back only while the document has had no first contentful
   paint and the cap has not passed. After that it never comes back.
4. **Gate** (section 4): the one read of `settings` and `verdicts` (the second key stays empty
   until M7), pure decision function in `src/core/settings` with unit tests for every branch,
   `storage.onChanged` and `pageshow` handling.
5. **Base sheet** (REWRITE-RULES.md section 10).
6. **Reconcile for the document** (RUNTIME.md section 5): mutation observer, `load` and `error`
   capture, the animation frame check that runs only while a link is loading, `media`, `disabled`,
   `href` and `rel` changes, removal of sheets.
7. **Sheet states and time slicing** (section 6).
8. **Late fix-up** for lost shorthands in same-origin linked sheets.
9. **Status and probe** (section 8, TESTING.md "Engine probe"). The probe carries `t0`, the
   `performance.timeOrigin` of its document.
10. **Registration** in the service worker (ARCHITECTURE.md section 4): on install, on startup,
    and on every settings change. Patterns of the form `*://*.H/*`, with the narrow form for an
    excluded host that has a subdomain that is on. Read `getRegisteredContentScripts()` first,
    then update the ids that exist and register the missing ones (pitfall P33). Unit test for
    "settings to `matches` and `excludeMatches`", subdomain cases included.

    **Open tabs.** When a site is switched on, the worker injects the engine into the open tabs
    of that host with `chrome.scripting.executeScript` (RUNTIME.md section 4). The engine is
    idempotent: a second injection into the same document only re-runs the gate. The hook script
    joins the registration and the injection in M4.

11. **Popup v0**: site switch (on or off for this host), global switch, one status line
    ("12 sheets, 0 failed"). Plain and functional. The real UI is M5.
12. **Special documents**: plain text, JSON, bare image (fixture F70).
13. **Fixtures**: F03, F04, F05, F07, F12, F20 to F25, F27 to F30, F50, F58, F70. F51 exists since
    M0 and is same origin as a whole. F11 gets its `same` probes, a `null` threshold for `identity`
    and the `later` overlay for M7 (TESTING.md section 4). Each with probes. F07 (controls drawn
    with CSS) is a copy of `research/spike/controls.html` with the 23 pair probes of TESTING.md
    section 4. It starts with two waived probes, and the harness must know the pair probe keys
    listed there (`pseudo`, `svg:` props, `max`, `relative`, `waive`).
14. **`pnpm tune`** (TESTING.md section 9): a port of `research/spike/palette-tune.mjs` into the
    harness. Like the spike script it injects the engine bundle with each parameter set, so no
    extension is loaded. Check: on F10 the page without the engine gives 15 / 5 (below 4.5, below
    3), the set `M 0.8, S 0.45` gives 15 / 5 / 12 (with "worse"), `M 0.5, S 0.45` gives 7 / 2 / 4
    and the defaults give 5 / 0 / 4, as in `research/README.md`.
15. **`pnpm sites`** (TESTING.md section 10): a port of `research/spike/run-pages.mjs` that loads
    the built extension. Variants `none` and `okdark`, optional `flag` and `darkreader`, a wait of
    1.5 s after `load` (pitfall P12), one side by side picture per URL and the table in
    `harness/out/sites/`. Report only, no thresholds. Until the owner gives his list (STATUS.md,
    open question 4), try it on a few pages of `research/README.md`. The tool drives the built
    extension and nothing else: it never fetches a URL itself and never hands text to page script
    (pitfall P43, DECISIONS.md D31). The extension gets every style sheet text the way it does
    for a user. Do not port `sheetBodies` or `isolatedWorld` of `research/spike/_env.mjs`: they
    exist only because the reference engine runs without an extension.
16. **Tuning pass 1.** Run `pnpm tune` on F10 and on the form fixtures. Confirm the default
    parameters or change them by the rules of COLOR.md section 10. Record the tables.

## Acceptance (all through `pnpm e2e`, with the real extension)

- Every fixture tagged M3 passes its thresholds: `lightShare`, `below3`, `worse`, `probes`,
  `consoleErrors`, `failed`, `lost`, `unscoped` and `unclosed` at 0 unless waived with a reason.
  `asked` is reported per fixture and has no threshold (TESTING.md section 5).
- `domDiff` is identical on every fixture.
- `flashFrames` is 0 on F51, F58 and F03 with a 300 ms CSS delay.
- F11 (native dark): all `same` probes pass. `identity` is reported only until M7 (TESTING.md
  section 4).
- F50 (strict CSP with Trusted Types): no console error, fully dark.
- F30: print emulation shows the original colours.
- F07: at least 21 of 23 probes pass, and only the two known ones may carry a waiver. The side by
  side picture shows every tick, chevron, arrow and icon of the page (look at it, TESTING.md
  section 7).
- Switching a site off in the popup: open tabs of that host turn light without reload, and after a
  reload the engine probe of that document is absent (no probe carries its
  `performance.timeOrigin`: the script was not injected).
- Switching the site on again turns the open tab dark without a reload.
- Engine bundle at most 30 KB minified.

## Dogfood

Tell the owner how to load `.output/chrome-mv3` (chrome://extensions, developer mode, "Load
unpacked"), and that Dark Reader should be off on the sites he tries. Ask him to note sites that
look wrong. Each report becomes a fixture (TESTING.md section 10).

## Report to the owner

The metric table for all M3 fixtures next to the `flag` and `darkreader` columns, four side by
side pictures (forms, drawn controls, palettes, variables), known gaps that M4 closes.
