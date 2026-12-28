# M4. Full coverage

**Goal.** Everything a modern page uses to style itself is mirrored: shadow DOM, constructed
sheets, CSS-in-JS, cross-origin style sheets, frames, inline styles, presentational attributes,
SVG.

**Read first.** `docs/RUNTIME.md` sections 3, 5 to 9 and 13, `docs/REWRITE-RULES.md` sections 10,
11, 14 and 16, `docs/ARCHITECTURE.md` sections 7 and 8, `docs/PITFALLS.md` P18 to P23, P32 and P36,
`docs/DECISIONS.md` D26, D28 and D29.

**Branches.** One per task group: `feature/m4-hook`, `feature/m4-shadow`, `feature/m4-cssom`,
`feature/m4-cross-origin`, `feature/m4-inline`, `feature/m4-frames`.

## Tasks

1. **Hook script** (RUNTIME.md section 9): MAIN world, registered before the engine, at most 2 KB.
   It also wraps the setter of `disabled` on `StyleSheet.prototype`, and it reports an edit
   inside a grouping rule with its own event, `okdark:group`. Test that
   `Function.prototype.toString.call(CSSStyleSheet.prototype.insertRule)` returns
   `function () { [native code] }` (a Proxy loses the method name, pitfall P32), and that page
   code behaves the same with and without the hook (return values, thrown errors, `this`).
   The hook installs once per document (the `Symbol.for('okdark.hook')` mark): test that a second
   injection wraps nothing again. Add the hook to the registration and to the injection into open
   tabs of M3 task 10, with `world: 'MAIN'`.
2. **Roots manager**: discovery by hook event, sweep and added custom elements; closed roots via
   `chrome.dom.openOrClosedShadowRoot`; a listener per root; the retry list for detached hosts;
   shared sheets walked once; `<style>` texts deduplicated across roots.
3. **`adoptedStyleSheets`**: page assignments keep our sheets (same task), page adopted sheets are
   mirrored, `push` is caught by the next reconcile.
4. **CSSOM edits** (RUNTIME.md section 6, "Changes to a known sheet"): hook events are hints that
   name the sheet. On a hint the sheet is walked again over its top-level rules with the per rule
   memo. `okdark:group` first drops the memo entries of that sheet's at-rules. Hints of one task
   are handled once, in a microtask. There is no change detector. First test whether Chrome keeps
   `CSSRule` object identity across `insertRule` and `deleteRule`. If not, key the memo by
   `cssText` and write that under "Plan corrections".
   A line decision depends on other rules of the same sheet (REWRITE-RULES.md R48), so the memo
   needs the record of looked up selectors described in RUNTIME.md section 6, "Line decisions and
   the memo". That part is **designed, not run**: build it test first. The test inserts a rule
   that gives a bubble its background after the rule of its arrow was walked, and compares the
   mirror with a fresh walk of the same sheet.
5. **Cross-origin sheets**: `css.fetch` in the service worker with every check of ARCHITECTURE.md
   section 8 (unit tests for the validation function: scheme, private hosts, content type, size),
   `@import` extraction, state handling, curtain condition 2. The fetch starts when the `<link>`
   is seen, not at `load`, and the link is `pending` from that moment (RUNTIME.md section 6). The
   entry is keyed by the link element until its sheet exists. An unreadable `@import` inside a
   readable sheet is fetched the same way and walked in place. The curtain may come back until
   first contentful paint (RUNTIME.md section 3).
6. **Inline styles** (R41) and **attributes** (R42) with the caps of RUNTIME.md section 7: the
   one-shot functions of M2 task 12 become incremental. The inline rule is
   `:where([style="..."])` (pitfall P36), and check T14c is a probe in F40. An inline block has no
   selector: its line colours are judged by the block's own facts only (R48).
7. **SVG**: F26 has three cases: an icon set, a chart with a white background rect and dark
   bars, a multi-colour illustration. Probes assert that icons follow the text colour and that
   shapes keep a contrast of at least 3 against what is behind them. The plain rules pass the
   icons and fail the other two (limit L10). Try R43 and R44 (REWRITE-RULES.md section 11), keep
   each only if F26 improves and nothing else regresses, and record the outcome.
8. **Frames**: decision by top origin, `about:blank`, `srcdoc`, sandboxed frames, cross-origin
   frames (each runs its own engine).
9. **Page tricks**: `<base href>` (R11), `document.write`, `document.open` after load, a
   single page app route change.
10. **Fixtures**: F06, F26, F40 to F45, F47 to F49, F52, F56, F57. F41 records limit L15 with a
    waived probe.

## Acceptance

- Every fixture tagged M4 or earlier passes its thresholds with the real extension.
- `domDiff` identical everywhere. On pages with shadow roots the content of every root is compared
  too (the fixtures keep their roots in `window.__roots` so the test can reach closed ones).
- F45 (200 components, shared sheets): each distinct sheet is walked exactly once (probe counter).
- F47: after 1000 `insertRule` calls spread over 10 frames, all rules are mirrored and total engine
  time is below 50 ms (probe timing).
- F47: a surface rule inserted after the line rule that depends on it gives the same mirror text as
  a fresh walk, and rules that looked nothing up are not walked again (probe counter).
- F49 and case (a) of F56: no light frame on a cold load (`flashFrames` 0), the curtain covers the
  fetch. Case (b) of F56: `flashFrames` is recorded in `docs/STATUS.md`, not enforced (RUNTIME.md
  section 14).
- `css.fetch` refuses: `file:`, `chrome-extension:`, a private address from a public page, a
  response that is not `text/css`, a body over 5 MB.
- Engine at most 30 KB, hook at most 2 KB.

## Dogfood

Second build for the owner. From here most sites should work. Collect his list of wrong sites
again.

## Report to the owner

Metric table for all fixtures, pictures of a shadow DOM page and a CSS-in-JS page, list of limits
that remain (REWRITE-RULES.md section 14) with one sentence each.
