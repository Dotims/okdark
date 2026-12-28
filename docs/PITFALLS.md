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

## Found by the security review

All of them are **verified** in the spike (`research/README.md`, "Output safety"). P38 to P43 come
from the work after the first review, P44 to P52 from the work after the second and the third.
The rules that cover all but P43 are in REWRITE-RULES.md section 17. Its 2 principles are the
short form of this whole part: check what is written, not what was read, and never model the CSS
tokenizer to decide what is safe. "The gate" in this part is the output gate of that section, not
the start-up gate of RUNTIME.md section 4.

**P38. A form feed or a carriage return in page text ends a CSS string.**
You see: an element with the attribute
`style="color:#333;&#12;]){} #p{color:rgb(1, 2, 3)!important} y[a=&quot;"` gives another element,
`#p`, the colour `rgb(1, 2, 3)`, and every inline rule written after it is gone. Why: the attribute
text was written into `[style="..."]` with only `\`, `"` and the line feed escaped. CSS
preprocessing turns a form feed and a carriage return into newlines, and a newline ends a string,
so the rest of the attribute became rules of our sheet. One `bgcolor` attribute with a form feed
broke the whole attribute sheet in the same way. Do: write every string the engine builds with
`cssString()`, which escapes all control characters (REWRITE-RULES.md R51, checks T46, T46b, T46c).

**P39. The browser accepts a value that ends open, and gives it back open.**
You see: the rules after one declaration are missing from the mirror, or the text of a string
shows up as live rules. Why: `style.setProperty('--p', 'var(--x) url("a')` is accepted, and
`getPropertyValue` returns it unchanged, still open. The same holds for `"abc`, for `a { b`, and
for `color: var(--x, "open` as the last declaration of a `<style>` element: at the end of a sheet
or an attribute the browser closes everything itself. In the middle of our sheet nothing does.
Do: every declaration and every block is checked at the moment it is written (`whole` and `wrap`,
REWRITE-RULES.md R55). A text that is not closed is not written and is counted in `unclosed`
(check T51). Do not try to list the places where a text can be open: P44.

**P40. `style[i]` gives a custom property name unescaped.**
You see: a page rule with a custom property whose name is written with escapes, like
`--a\}\#p\{color\:rgb\(1\,2\,3\)\!important\}x\{y`, gives the element `#p` the colour
`rgb(1, 2, 3)`. Why: `style[i]` returns the name with the escapes resolved (`--e\;x\}y` reads
back as `--e;x}y`), while `cssText` keeps them. Written as is, the `}` closes our rule and the rest
of the name is a rule. Do: write the name escaped, with `CSS.escape()` in the reference and with
core's `escapeIdent` in production (REWRITE-RULES.md R50 and R55, check T50). More names of this
kind: P45.

**P41. A pattern over style sheet source reads text inside strings.**
You see: a border takes the colour of the wrong variable (`rgb(211, 0, 0)` where
`rgb(4, 101, 239)` was right), or the text of a string in a nested rule becomes live rules. Why:
the scan for lost shorthands (R25) ran its regular expression over the raw source, and
`content: "x;border:var(--x) solid;"` looks like a declaration to it. With
`background:var(--z, 'a) ` inside a string the cut text had an open quote. Do: run the pattern on
a copy in which comments, strings, bare `url()` bodies and escapes are blanked with every offset
kept, cut the value from the original text, and write it only if it is closed and the browser
accepts it as that declaration (REWRITE-RULES.md R25, R50 and R55, checks T49, T49b and T52).

**P42. `trim()` and pattern replaces cut escapes in half.**
You see: the rule after a `url()` with an escaped quote is not mirrored, a relative URL with an
escape resolves to a wrong path (`im\61 ge.png` became `im/61%20ge.png`), or the declaration after
a custom property is lost. Why: a pattern that rewrote `url('?a\') foo')` lost the closing quote,
so the string never closed and took the rules after it. `trim()` turned `#fff \ ` (an escaped
space at the end) into `#fff \`, and that backslash then escaped our `;`. Do: one scanner in
which a backslash and the character after it are one unit, `tidy()` in place of `trim()`, and
`url()` handled as one whole token (REWRITE-RULES.md R53 and R54, checks T47, T47b and T48).

**P43. A test tool that fetches for a page lets the page read the developer's network.**
You see: nothing, until a hostile page is tested. Why: the first `run-pages.mjs` and
`profile-walk.mjs` asked the page for the URLs of its style sheets, fetched each of them from Node
and handed the bodies to a function in the page's main world. A page could name any URL the
machine can reach (localhost, the home network) and replace that function to read the answers.
Do: a test tool never fetches for a page. Take the bodies the browser itself loaded (`sheetBodies`
in `research/spike/_env.mjs`) and run the engine in an isolated world (`isolatedWorld`). In the
product the extension does all of it, and `pnpm sites` only drives the extension (TESTING.md
section 10, DECISIONS.md D31).

**P44. A list of "raw" inputs is never complete.**
You see: an inline style that ends with `background-color:env(x, 'open` swallows the inline rule
written after it. A keyframe block whose last custom property ends open is not mirrored. Why: step
1 of the fix checked only the inputs it knew to be raw, custom property values and values with
`var()`. The browser hands back the author's text in more places, and each of them can end open:
values with `env()`, `attr()`, `if()` or a dashed function, the `style.cssText` of a keyframe, the
`initialValue` of `@property`. A new CSS function can add one more. Do: keep no such list. Check
what is written: every declaration with `whole`, every block with `wrap` (REWRITE-RULES.md R55,
checks T54 and T55).

**P45. More names come unescaped than custom property names.**
You see: a page rule `@property --a\}\#p\{color\:rgb\(1\,2\,3\)\!important\}x\{ {...}` gives the
element `#p` the colour `rgb(1, 2, 3)`. Why: `CSSPropertyRule.name` hands the name back with its
escapes resolved, like `style[i]` (P40). So do `CSSKeyframesRule.name`, `CSSCounterStyleRule.name`
and `CSSFontPaletteValuesRule.name`. Escaped are `selectorText`, the start and end of `@scope`,
`CSSLayerBlockRule.name`, `CSSContainerRule.conditionText` and `containerName`,
`CSSPositionTryRule.name` and the `cssText` of `@namespace`. Do: write a name with `CSS.escape()`
(`escapeIdent` in production), and do not rely on this list either: `wrap` checks every prelude
whatever it holds (REWRITE-RULES.md R55, check T53).
The name inside a `var()` in raw text belongs here too. A split at the first comma is blind to
quotes: `var(") } #p{color:rgb(1 2 3)!important} x{ , " y)` gave the "name"
`") } #p{color:rgb(1 2 3)!important} x{`, and the probe got `rgb(1, 2, 3)`. Do: cut at the first
top-level comma (`topComma`) and use the text only if it is a whole custom property name
(`VAR_NAME`). Otherwise leave the token alone (check T52).

**P46. A hand-written reading of CSS tokens disagrees with the browser.**
You see: a text that the gate called closed breaks the sheet. The reader of step 2 followed the
CSS Syntax rules by hand and was wrong 5 times:

1. `<!--url(/*)"*/)`. The browser reads `<!--` as one token and then a url token. The reader took
   `--url` as a function name.
2. `\75<CR><LF>rl(/*)"*/)`. CR LF after a hex escape is one whitespace, so this spells `url(`.
3. `#url({)`. `#url` is a hash token and the `(` a plain bracket, not the start of a url token.
4. A selector that starts with `@media`. At the top level of a sheet it begins an at-rule.
5. U+0000 before `URL(/*/)1`. U+0000 becomes U+FFFD, a name character, before tokens are read, so
   the browser sees a longer name and a function.

The security review found the first 2, the fuzz test the other 3. A generator aimed at `url(` then
broke the sheet with 74 of 60 000 texts in every context. Why: whether `url(` starts one raw token
or a function depends on where the name before it starts, and that depends on every token before
it. A reader that decides this is a second tokenizer, and 2 tokenizers disagree somewhere. Do: do
not model the tokenizer. `sure()` answers only when every reading of the text agrees, and the
browser's own parser judges the rest (REWRITE-RULES.md R52, check T56, DECISIONS.md D32).

**P47. A fixed sentinel can be forged.**
You see: the judge calls the text `x var(--kb)}k{}/*` closed. Why: the judge puts the text between
2 marks in a scratch rule, and then looks for the second mark and for the rule after it. With a
constant name (`k`) the page writes both itself: its text ends the declaration and the rule, adds
a rule `k{}` of its own, and opens a comment that swallows the real ones. Do: the marks carry a
random name, made once per engine start with `crypto.getRandomValues`. The page cannot know it
(REWRITE-RULES.md R52). It lives in the isolated world only (ARCHITECTURE.md section 8).

**P48. Text that ends open is valid when it is parsed alone.**
You see: `CSS.supports('background', 'var(--x, "open')` is true, and a parse of such a text alone
calls it valid too. Why: at the end of a sheet, and at the end of the text given to
`CSS.supports`, the end of the file closes every open string, bracket and block. In the
middle of our sheet nothing does. Do: a test for "closed" must put something after the text and
then look for it. The judge writes a second mark and a second rule behind the text
(REWRITE-RULES.md R52). `CSS.supports` and a parse of the text alone are never the gate.
`CSS.supports` is still the right question for "does the browser accept this declaration" (R25).

**P49. A last backslash takes the next character we write.**
You see: the text `a\` passes the judge, and in the mirror the `;` or the `{` behind it is gone.
Why: in the scratch rule the backslash escapes the space before the second mark, so the value
still ends with the mark. In the mirror it escapes our `;`, `}` or `{`. Do: a text that ends in an
odd number of backslashes is refused before the parser is asked, and `sure()` refuses it too
(REWRITE-RULES.md R52). The legal case, an escaped space at the end, is kept whole by `tidy()`
(P42).

**P50. Text in the place of a selector can be a declaration or an at-rule.**
You see: a nested mirror rule turns into a custom property, or a mirror gets an at-rule that the
walker did not write. Why: inside a style rule `--x:hover{...}` is a custom property declaration
whose value swallows the block, and so is `\2d-x:y{...}`. `o{color:red;--x:hover{--b:1}}` gives
`o` the properties `color` and `--x` and no nested rule. At the top level of a sheet
`@media ...{}` begins an at-rule, and so does `<!--@media ...{}`, because the `<!--` is skipped
there. Chrome drops a rule with such a selector at the top level and directly inside `@media`, so
a real sheet hands none over. The danger is text that only passes for a selector. Do: `fits()`. A
prelude without a keyword of ours must not begin, after whitespace, with `-`, `\`, `/` or `@`, and
the judge is asked about it only when it holds no `@` at all (REWRITE-RULES.md R55).

**P51. A fuzz test that passes proves little.**
You see: hundreds of thousands of random texts and 0 failures, while a part of the gate is not
needed, or is never reached by the test. Why: random text seldom builds the one sequence that a
check exists for, and a passing run does not say which checks it used. Do: break the gate on
purpose. `fuzz-gate-mutants.mjs` makes 15 copies of the engine, each with one part of the gate
taken out, and the gate fuzz must fail on every copy. A mutant that survives means that the part
is not proven needed or that no case reaches it. 2 tests of the first judge survived (no nested
rule in the scratch rule, exactly 2 declarations): they were redundant and were removed. The fixed
rows of `fuzz-gate.mjs` now hold one text for each part. A mutant whose text is no longer found in
the source fails the run, so the test cannot fall silent when the code changes (TESTING.md
section 2).

**P52. Asking `CSS.supports` for every hit of the source scan is slow.**
You see: the walk of a large sheet gets slower once recovered declarations are checked with
`CSS.supports`. Why: the scan for lost shorthands (R25) finds every handled shorthand with a
`var()` in the whole source, and only the few blocks with pending longhands ever look one up. Do:
ask at the point of use and keep the answer on the entry (REWRITE-RULES.md R25 and R55).

## Found by the cost measurements

**P53. A best of N whole walks on a busy machine is not a measurement.**
You see: one run on a loaded machine gave 316 ms for the engine of step 2 and 317 ms for the final
engine, each the best whole walk of 15 rounds, and the plan said that the parser as judge was
free. The pair did not repeat. Later runs on the same busy machine put the final engine up to 23%
behind the engine of step 2, and runs disagreed with each other by up to 15 percentage points.
Why: a walk of 24 sheets takes hundreds of milliseconds, and on a busy machine hardly one whole
walk is free of a busy moment. The best of N whole walks is then still a sample of the noise, and
2 engines measured at different moments met different noise. Do: alternate the engines inside one
run, keep the best time of each sheet over the rounds and add those up
(`research/spike/bench-gate.mjs`). Compare numbers only inside one run. Repeat the run. Write "not
known" when the runs disagree. Measure on a quiet machine before a decision rests on the number,
and on the laptop never in minutes 50 to 59 (P28).

**P54. A number taken from the first prototype outlived the prototype.**
You see: 2 budgets of the plan that the engine cannot meet although nothing is broken. "Mirror
text at most 50% of the source CSS" stood next to mirrors of up to 2.12 times the source, and
"cached sheet 3 ms per 1000 source rules" next to a parse of up to 7.2 ms. Why: the 35% and the
8 ms behind them were measured on the first prototype, an engine without companions and without
fallbacks. The engine then gained both, the mirror grew past the source, and the old numbers
stayed in the plan as limits, with no command next to them. Do: when the engine gains rules,
measure the budgets again, on a page of literals and on a page of variables, and write the
command next to the number (`research/spike/bench-mirror.mjs` for these 2). A reference number
without a command that gives it again is not trusted.
