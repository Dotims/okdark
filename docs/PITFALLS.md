# Pitfalls

Traps that cost time in the spike. Each one: what you see, why, what to do.
Read this before debugging anything that "should work".

## CSS and CSSOM

**P1. A `var()` shorthand followed by one of its longhands disappears from CSSOM.**
You see: a block like `background: linear-gradient(#fff, var(--x)); background-repeat: no-repeat`
shows `background-image: ""` and `getPropertyValue('background')` is empty. `cssText` and the Typed
OM are empty too. Why: the shorthand is kept as unparsed text only while it is intact. Do: recover
the text from the sheet source (REWRITE-RULES.md, R25). Proof: `research/spike/lost-shorthand.mjs`.

**P2. Mirroring a shorthand breaks sprites.**
You see: icons shift or tile. Why: `background: X` resets position, size and repeat set by another
rule. Do: emit longhands only (R4).

**P3. Skipping "unchanged" declarations breaks the cascade.**
You see: a colour from a weaker rule shows through. Why: the mirror of a weaker rule now beats the
original of the stronger one. Do: mirror every tracked declaration (R3).

**P4. Wrapping a CSS-wide keyword makes the declaration invalid.**
You see: `color: inherit` turns into the initial colour. Why: `oklch(from inherit ...)` is not a
colour. Do: copy `inherit`, `initial`, `unset`, `revert`, `revert-layer` unchanged (R6).

**P5. A relative colour on something that is not a colour fails silently.**
You see: `background-color` becomes transparent, `background-image` becomes `none`. Why: the
declaration is invalid at computed-value time and acts like `unset`. Do: follow R13 (struct mode
keeps the original as fallback) and R22 (do not guess image layers).

**P6. `@property` companions and `@function` are slow.**
Measured: registering companions with `@property` made a root variable change cost 367 ms against
233 ms for plain companions (baseline 77 to 88 ms). CSS `@function` made style recalc 14 to 20
times slower. Do: plain custom properties, no `@function`.

**P7. Dynamic colours compute to `oklch(...)`.**
You see: a page script that parses `getComputedStyle(...).color` with an `rgb(` pattern breaks.
Do: literals and companions are written as `rgb()`; the relative form is the fallback only.

**P8. JavaScript and the browser must clip the same way.**
You see: a literal and the same colour through a variable differ slightly. Why: different gamut
handling. Do: clamp linear RGB per channel, as in COLOR.md section 1. Do not "improve" it.

**P9. A constructed sheet has no base URL and ignores `@import`.**
You see: mirrored `url(img.png)` loads from the page URL, imports vanish. Do: make URLs absolute
(R11), walk imports yourself (R38, RUNTIME.md section 6).

**P10. `selectorText` is canonical, source selectors are not.**
You see: a source lookup by selector misses (`a>b` versus `a > b`). Do: canonicalise the source
prelude through a scratch `CSSStyleSheet` (R25, step 3).

**P11. Nested bare declarations are separate rule objects.**
You see: declarations after a nested rule are missing. Why: they live in `CSSNestedDeclarations`,
not in the parent `style`. Do: R35.

**P12. Transitions make a colour look wrong for a moment.**
You see: a test reads a grey that is neither the old nor the new colour. Measured on rossmann.pl:
its consent box (`#cmpbox`, `transition: background-color 0.9s`) was `rgb(79, 79, 79)` 400 ms
after the engine was applied and `rgb(18, 18, 18)` after 3.4 s. Do: in tests wait for transitions
to end, or disable them in the fixture. `research/spike/run-pages.mjs` waits 1.5 s before its
screenshot, and `pnpm sites` does the same. In the product this does not show, because mirrors
exist before the first paint. The one place where it does matter is the native dark measure (P31).

**P13. The site may already be dark.**
You see: "the engine did nothing" on tailwindcss.com, MDN, Bootstrap 5.3 docs. Why: they follow
`prefers-color-scheme` and the test browser was set to dark. Do: set `colorScheme: 'light'` in
tests that are meant to exercise the engine.

**P14. `print` mirrors would darken printouts.**
Do: every sheet we adopt gets `media: 'screen'`, print-only rules are skipped (R29). What "print
only" means: P35.

## Extension platform

**P15. Chrome's own force dark flag has no opt-out that works in every version.**
In Chrome 156 neither `color-scheme: only light` nor the `color-scheme` meta tag stops it. In
Chrome for Testing 161 `only light` on an element does, the meta tag frees the elements that have
no `color-scheme` of their own, and `:root{color-scheme:only light}` in a style sheet does not
free the elements inside. The first plan said "cannot be opted out", from a run with one version.
Do: never build on an opt-out. Detect the flag and stand down (RUNTIME.md section 2). Proof:
`research/spike/chrome-flag.mjs`, which takes the path of a Chrome binary as an optional argument.

**P16. `<head>` does not exist at `document_start`.**
Anything that needs a DOM node has no place to go yet. Adopted sheets work at once. Another reason
for the no-DOM design.

**P17. Storage and the service worker are slow on a cold navigation.**
5 ms warm, up to 124 ms (storage) and 131 ms (worker) cold. Do: curtain first, decide after the
read (RUNTIME.md sections 3 and 4). Never block on the worker to start.

**P18. Cross-origin sheets without CORS throw on `cssRules`.**
`SecurityError`. The content script cannot read them. Do: fetch the text in the service worker.

**P19. Events from inside a closed shadow tree hide their target.**
A document level listener sees the outermost host. Do: add a listener on every root the engine
knows (RUNTIME.md section 5).

**P20. `attachShadow` usually runs on a detached host.**
An event dispatched there never reaches `document`. Do: retry list in the hook.

**P21. Page code replaces `adoptedStyleSheets` wholesale.**
Lit assigns a new array and our sheets are gone. Do: the hook reports the assignment, reconcile puts
ours back in the same task. `push()` cannot be observed.

**P22. Branded Chrome ignores `--load-extension`.**
Use Playwright's Chromium (Chrome for Testing) for extension tests.

**P23. Content script bundlers add wrappers.**
The MAIN world hook has a 2 KB budget. Check the built file. If the framework's content script
wrapper is too big, build the hook as a plain script entry.

**P24. Package install scripts may be blocked.**
On this machine pnpm and npm block `postinstall` scripts by default. After install check that
`esbuild` (and any other native tool) actually works, and allow its build script in the package
manager config if needed (pnpm: `allowBuilds` in `pnpm-workspace.yaml`, as other projects here do).

## Testing

**P25. Headless sites answer with bot checks.**
matemaks.pl, pracuj.pl and lingscars.com returned a challenge page. A screenshot of that says
nothing about the engine. Do: fixtures. Real sites only by dogfooding (TESTING.md section 10).

**P26. A whole-sheet `try/catch` hides everything after the first bad rule.**
The first prototype left Rossmann grey that way. Do: catch per rule, count the failures, report
them in the status.

**P27. The shell working directory resets between commands in this environment.**
Use absolute paths or `cd` inside the same command.

**P28. Measuring in the wrong minute.**
The laptop throttles its CPU in minutes 50 to 59. A benchmark from that window is noise.

## Controls drawn with CSS

**P29. A border colour alone does not tell its job.**
You see: after darkening, the white tick of a checkbox is dark grey on its blue box, the arrow of
a tooltip is grey under a black bubble, a white caret on a dark bar has gone. Why: borders draw
hairlines, ticks and chevrons (two borders and a 45 degree turn), triangles (a box of size zero)
and "gaps" in the page colour. One role cannot be right for all of them. The first spike inverted
every border and got 9 of 23 marks wrong on `research/spike/controls.html`. Do: decide by the
surface the line is drawn on, from the sheet text only (REWRITE-RULES.md, section 16). Do not map
by colour, and do not probe the page at run time (DECISIONS.md, D23).

**P30. Icons hide inside strings and behind masks.**
You see: the arrow of a select, a check mark or a close button stays dark on a dark page although
every colour declaration was mirrored. Why: the icon is an SVG inside a `data:` URL, which a
colour scanner skips as a string, or it is a `background-color` seen through a `mask-image`, where
the "background" is the ink. Inside such an image `currentColor` and a missing paint are black,
whatever the text colour of the page is. Do: REWRITE-RULES.md R45 and R46. What still slips
through: a mask and its colour in different rules (limit L11) and icons in SVG files behind a
normal URL (limit L14, which also names the opposite error: a plain picture taken for an icon).

## Found by the review of the plan

**P31. A computed style read right after switching sheets is the start of a transition.**
You see: the native dark measure disables our sheets, reads the `background-color` of `body`, gets
our own dark colour, and calls a light page `dark`. Why: the page has
`transition: background-color` on `body` or on a panel. Disabling a sheet starts that transition,
and `getComputedStyle` returns its start value. Do: adopt a scratch sheet
`*, *::before, *::after { transition: none !important }` for the length of the measure, and read
one computed value again after the sheets are back, before the scratch sheet is dropped
(RUNTIME.md section 10).

**P32. `Function.prototype.toString` of a Proxy loses the method name.**
You see: after the hook wrapped it, `CSSStyleSheet.prototype.insertRule.toString()` gives
`function () { [native code] }`. The original gives `function insertRule() { [native code] }`.
Why: a Proxy is callable but has no source text of its own. Do: accept it. The test of M4 expects
exactly that string (RUNTIME.md section 9).

**P33. `registerContentScripts` throws on an id that is already registered.**
You see: after a browser restart or an extension update the registration call rejects with a
duplicate id error, and the registered sites no longer follow the settings. Why: registrations
persist across sessions, so the ids are still there. Do: read `getRegisteredContentScripts()`
first, then `updateContentScripts` for the ids that exist and `registerContentScripts` for the
missing ones (ARCHITECTURE.md section 4).

**P34. Playwright's default headless mode is the headless shell, and it loads no extension.**
You see: `launchPersistentContext` with `headless: true` and `--load-extension` starts fine, and
no service worker and no content script ever appear. Why: without a channel Playwright starts its
headless shell, a separate binary without extension support. Do: pass `channel: 'chromium'`, which
runs the full Chromium in headless mode (TESTING.md section 2). The spike got the same by pointing
`executablePath` at Playwright's full Chromium.

**P35. "Contains print" is not "print only".**
You see: rules inside `@media not print` or `@media print, (min-width: 1px)` are not mirrored and
keep their light colours on screen. Why: the first print test skipped every media list that
contained `print` and neither `screen` nor `all`. Both lists above apply on screen (checks T19b and
T19c failed with that test). Do: a list is print only when every query of the comma separated
list starts with `print` or `only print` (REWRITE-RULES.md R29).

**P36. A helper rule with `!important` and a specificity above zero beats mirrored page rules.**
You see: an element with an inline `color` and a page rule `.x { color: red !important }` shows
the mirrored inline colour, not red. Why: our inline rule was `[style="..."] { ... !important }`,
specificity (0,1,0). It comes after the mirrors, so it won against every important page rule of
equal or lower specificity (check T14c failed). Do: wrap the selector of a helper rule in
`:where()`, which gives it zero specificity (REWRITE-RULES.md R41 and R42, DECISIONS.md D29).

**P37. An audit keyed by text merges samples.**
You see: the contrast audit reports fewer samples than the page has text elements, and a poor
sample hides behind a good one with the same text. Why: the first `palette-tune.mjs` kept its
rows in a map keyed by the text, so elements with equal text ("link", "Head", "cell") became one
row. The palette fixture read 66 / 13 / 4 (samples, below 4.5, below 3) where it has 69 / 15 / 5.
Do: one sample per element (TESTING.md section 5).
