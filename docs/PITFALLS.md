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
Do: literals and companions are written as sRGB colours; the relative form is the fallback only.

**P8. JavaScript and the browser must clip the same way.**
You see: a literal and the same colour through a variable differ slightly. Why: different gamut
handling. Do: clamp linear RGB per channel, as in COLOR.md section 1. Do not "improve" it.

**P9. A constructed sheet has no base URL and ignores `@import`.**
You see: mirrored `url(img.png)` loads from the page URL, imports vanish. Do: make URLs absolute
(R11). For the imports of a fetched text do not look for `@import` with a pattern: put the text into
a `<style>` of an inert document (`document.implementation.createHTMLDocument('')`), where the
parser gives the imports as rules and nothing is loaded or run (R38, RUNTIME.md section 6).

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
Do: every sheet we adopt gets the media text `screen, okdark`, which never applies in print.
Print-only rules are skipped (R29). What "print only" means: P35.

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
ours back in the same task. A `push()` calls no setter, but the page has to read the list first, so
the hook reports the getter too.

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
every colour declaration was mirrored. Why: the icon is an SVG inside a `data:` URL, which a colour
scanner skips as a string, or it is a `background-color` seen through a `mask-image`, where the
"background" is the ink. Inside such an image `currentColor` and a missing paint are black, whatever
the text colour of the page is. The mask and the colour often come from two different rules. Do:
REWRITE-RULES.md R45 and R46. Icons in SVG files behind a normal URL are pictures: section 18 there.
What still slips through is limit L14, which also names the opposite error: a plain picture taken
for an icon.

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

## Found while building M0 to M7

All of them are **verified**, on Chromium 161 unless something else is said. Where a test holds the
fact, it is named.

### CSS

**P55. The copy that `<use>` makes has no `svg` around it.**
You see: an icon from a sprite (`<use href="#icon">`) keeps its dark paint, although a rule for it
is in our sheet. Why: the copy lives in a shadow tree of its own, and rules are matched inside that
tree. `[fill="#333"]`, `symbol[...] [fill]` and `symbol:has(...)` reach it, `svg [fill]` does not.
Do: name the paint alone, or its `symbol`, never an `svg` ancestor (REWRITE-RULES.md R42 and R43).

**P56. `revert-layer` does not mean "as the page has it".**
You see: a paint that was meant to stay falls back to another colour. Why: `fill: revert-layer` in
our rule shows a presentational attribute again, but `revert-layer !important` does not bring back
an inline style. Do: write the colour of the page into the rule, as the branch of the switch that
keeps it (R43).

**P57. `!important` turns the order of cascade layers around.**
You see: a cover with `!important` and the specificity of `*` is beaten by a page rule like
`#top .bar { background: #fff !important }`. Why: outside of layers specificity decides. An
important rule inside a layer beats every important rule outside of layers, whatever its
specificity. Do: a layer is the strongest place for an important rule of ours, but such a sheet may
not come and go (P97). So the curtain has no layer, and its selector counts as 3 ids (RUNTIME.md
section 3). A page rule with more ids, an important rule in a layer of the page and an important
inline style still win.

**P58. A rule in the first cascade layer of the page loses to every other rule.**
You see: our rule for `bgcolor` beats a page rule in a layer, which an attribute never does. Why: a
rule outside of layers beats all layers, also with zero specificity. Do: put such rules into the
layer that the page names first (R42, `tests/browser/attributes.spec.ts`). A layer of our own would
come last and win.

**P59. `background-image: none` stops the load, `background-size: 0 0` does not.**
You see: the pictures of a page start to load only when the curtain goes. Why: the browser asks only
for the pictures of the computed style. Do: hide a background by its size (RUNTIME.md section 3).

**P60. A rule with `:has()` for every paint makes the page slow.**
Measured: 300 such rules on 8404 elements with 300 icons take 274 ms per full style recalculation.
The page alone takes 36.5 ms, with plain attribute rules 34.4 ms, with `:is(svg, symbol):has(...)`
385 ms, with a list of selectors 723 ms. Do: one rule with `:has()` per kind of drawing, on its
root, and switches for the rest (DECISIONS.md D34).

**P61. A style sheet that is off says `disabled: false`.**
You see: a page gets the colours of its "night" sheet that nobody has chosen. Why:
`document.styleSheets` lists alternate sheets and titled sheets of another set, and Chrome says
`disabled: false` for them although they do not apply. A sheet with a title applies only when the
title is the preferred one, which is the first title of a sheet that is not alternate. Setting
`link.disabled` to true and back to false switches such a sheet on. Do: `inUse()` in
`src/engine/sheets.ts` (fixture F24).

**P62. A sheet with an `@import` is painted before its `load` event.**
You see: one light frame of an imported sheet. Why: Chrome paints the sheet when the import arrives,
and the `load` event comes a task later. Do: look for an import that is on its way in every frame,
as long as there is one (`tests/e2e/loading.spec.ts`).

**P63. `mask-image` is empty when `mask` holds a `var()`.**
You see: an icon with `mask: var(--icon) center / contain no-repeat` is not known as one. Why:
longhands of a shorthand with `var()` read as an empty text (as in P1, but here the shorthand itself
can be read). Do: read `mask` when `mask-image` is empty (R46).

**P64. A page can have variables that look like ours.**
You see: a page variable `--dm-accent` is not mirrored. Why: the reference engine took every name
with `--dm` in front for its own. Do: ours are only names that begin with `--dm--` or end like a
companion (`--x--dmbg`, `--x--dmfg` and so on): `isOurs()` in `src/core/rewrite/tokens.ts`.

**P65. The placeholder of a field keeps a colour that is made for white.**
You see: the text in an empty dark field can hardly be read, although the page sets no colour for
it. Why: the browser's own `::placeholder` colour is made for a white field, and it is the same in a
dark one. Do: one rule with a lighter grey as soon as an element has a `placeholder` (R42).

**P66. A pattern with two ways to read an escape can hang the tab.**
You see: the walk of a sheet with a custom property name full of escapes does not end. Why: a hex
escape has 1 to 6 digits, and a pattern that lets each of them also be a normal character of the
name tries every combination before it gives up, which is exponential in the number of escapes. Do:
a pattern in which every text can be read in one way only (`ESCAPE` in
`src/core/rewrite/tokens.ts`). The unit test "reads a name full of escapes in linear time" gives it
5000 of them.

### Pages

**P67. A form hides its own members behind its inputs.**
You see: the engine stops on a page with `<input name="style">` or `<input name="getAttribute">`.
Why: `form.style` is then the input. Do: read a form through the prototype (`real()` in
`src/engine/form.ts`).

**P68. The policy of the page judges our pictures, and a style question of ours gets past it.**
You see: under `img-src 'self'` a `data:` picture in a sheet of ours is blocked: `content` on an
`<img>` falls back to the original, a `background-image` goes blank, and each is reported as a
violation. `blob:` URLs and `filter: url(data:...)` are blocked too. Why: the sheet belongs to the
document. But when the engine calls `getComputedStyle()` from the isolated world, the browser loads
the pictures of that style with the rights of the isolated world: ours, and also those of the page
that its policy has stopped. Do: never ask for a style before the world of the page has brought all
styles up to date (`freshStyle()`), and ask the policy about a kind of address before it is used
(RUNTIME.md, sections 9 and 15; "what the policy of a page stops is not asked for by the extension"
in `tests/e2e/requests.spec.ts`).

### Extension platform

**P69. `updateContentScripts` resets what it is not told.**
You see: registered scripts are gone after a restart of the browser. Why: an update without
`persistAcrossSessions` sets it to false. And Chrome hands the patterns back in an order of its own,
so a plain comparison finds a difference every time. Do: pass the complete script, and compare
sorted lists (`tests/unit/background/registration.test.ts`).

**P70. `SetIcon({ path })` throws in a service worker.**
You see: the worker cannot make a `declarativeContent` action that changes the icon. Do: decode the
files with `createImageBitmap` and pass `imageData` (`src/background/icon.ts`).

**P71. Checking `response.url` after a redirect is too late.**
You see: nothing. The worker followed a public URL to an address inside the user's network, and the
check then refused the answer. Why: by that time the request has been made. Do: `redirect: 'manual'`
(DECISIONS.md D33, "follows no redirect: nothing is asked where it leads" in
`tests/e2e/worker.spec.ts`).

**P72. Frames of one origin share `sessionStorage`.**
You see: the report of the engine in the top page is that of a frame. Do: one key per document, with
`performance.timeOrigin` in it (TESTING.md section 5).

### Testing

**P73. The clock says nothing on a busy machine, and the processor time is not the whole truth.**
You see: the time of the engine triples while another program runs. Do: read `ScriptDuration` with
two CDP sessions at once, one with `timeDomain: 'threadTicks'` and one with `'timeTicks'`: their
ratio is the share of the processor that the scripts had. Each session has to set the media
emulation itself, or the next navigation forgets it. Even the processor time is up to 3 times higher
on a loaded machine, so such a value is reported and not judged (TESTING.md section 5).

**P74. Chrome prerenders nothing while a debugger is attached.**
You see: a speculation rule is there and the page is never prerendered (reason
`PrerenderingDisabledByDevTools`). Playwright is such a debugger. Do: play the event
`prerenderingchange`, and say that a real activation is not tested (`tests/e2e/returning.spec.ts`).

**P75. Playwright switches the back/forward cache off.**
You see: going back loads the page again. Do: launch with
`ignoreDefaultArgs: ['--disable-back-forward-cache']`, and prove in the test that the document was
kept (`tests/e2e/returning.spec.ts`).

**P76. Letters are light area.**
You see: a dark page that is right has a `lightShare` of 1 to 3%, and a page with much text is above
the limit. Do: count on a second screenshot without letters (TESTING.md section 5).

**P77. A flash before the engine starts is not ours, and hiding it from the metric hides a late engine.**
You see: a white frame at the start of some loads. Why: the browser may paint the empty page before
any script runs. Do: count frames from the start of the engine on, and prove apart from that that it
starts before the first script of the page (`tests/e2e/loading.spec.ts`).

**P78. An event at the first call of a burst comes too early.**
You see: a rule that a page inserted is not mirrored, once in many runs. Why: the hook sent its
event at the first call and the engine looked at once, before the second call came. Do: send it in a
microtask, after the last call ("a burst of calls" in `tests/browser/hook.spec.ts`).

## Found while building M8

Browser facts were seen in Chromium 161.

### Pictures

**P79. White letters on a clear ground look like a white plate.**
You see: a white logo turns black, or is gone. Why: all its outermost pixels are white, as with a
drawing on a white plate. Do: count the clear pixels between the first and the last solid one of
each row. Letters have gaps between them, a plate has none (R61, `rimOf()` in
`src/core/images/look.ts`).

**P80. A picture that was loaded for a question of ours is in no resource list.**
You see: the browser shows a background and `PerformanceObserver` never names its address, so nobody
looks at it. Why: Resource Timing says nothing about a picture that the browser loads because the
isolated world asked for a computed style, and nothing about the pictures of a cross-origin sheet
without CORS. Do: bring the styles up to date in the world of the page first (P68), and ask the
elements as well which background they show (`tokensInUse()` in `src/engine/images.ts`).

**P81. `content: url()` on an `<img>` replaces its natural size too.**
You see: an `<img>` without a width in the page gets another size with our copy. A copy that cannot
be loaded leaves a broken picture. Do: `image-set(url("...") <density>x)`, where the density is the
width of the copy divided by the natural width of the original (R68).

**P82. `createImageBitmap` cannot decode an SVG in a service worker.**
You see: every SVG file is refused there. Do: the engine draws it, with a `new Image()` that is in
no document and a `data:` address. That works under a strict policy of the page and in a sandboxed
frame too.

**P83. One more layer in front of a picture moves the positions of the page.**
You see: the photo is dark enough for its text, but it is tiled or in the wrong place. Why:
`background-size`, `-position` and `-repeat` are lists that count from the first layer, and they
often stand in other rules. Do: mix the black into the layer itself with `-webkit-cross-fade()`
(R67). `cross-fade()` without the prefix does not exist there.

**P84. A relative `url()` in a variable counts from the sheet that uses the variable.**
You see: a companion with an absolute address shows nothing, or another file. Why: the browser puts
the text of the variable in place first and reads the address after that. Do: a companion only for
an address that is absolute already (R19, limit L18).

### CSS

**P85. `all` reads back empty as soon as another declaration stands beside it.**
You see: a widget with `:host { all: initial; font: ... }` has black text on a dark ground. Why:
CSSOM gives the value of a shorthand only when all its longhands agree. Do: read a longhand that
nobody sets, `math-depth` (R59, fixture F42).

**P86. A filter of the page turns colours that we have turned already.**
You see: a white icon in a dark header is black. Why: the page made a black icon white with
`invert(1)`. Our mirror had made it light before, and the filter turned it back. Do: R58.

**P87. A filter that is copied into a keyframe or into a rule for a `style` text does harm.**
You see: a fade stands still, or an icon is turned twice. Why: our rule for a `style` text is
`!important`, which beats every animation, and a frame that we write again holds the declarations of
the page already. Do: write a filter there only when it has a shadow, and for a `style` text also
when R58 turns it. The two tests are not the same one: `invert(1)` slipped into keyframes that way
(R57).

**P88. A blend mode that hides a white plate hides the whole photo on a dark ground.**
You see: the products of a shop are gone. Why: `mix-blend-mode: multiply` with a dark tile is dark
everywhere. Do: R56.

### Testing and the live copy

**P89. The style of no element says what text on a photo lies on.**
You see: the measure of contrast has nothing to say about text on a picture or a gradient. Do: take
the page once with its letters and once without, and compare the ink with the ground that was
painted (`contrastOn()` in `harness/pixels.mjs`, TESTING.md section 5).

**P90. Two tests that ask for the same file share the HTTP cache.**
You see: a test that counts requests finds none. Do: a host name of its own for each test
(`tests/e2e/images.spec.ts`).

**P91. An unpacked extension that reloads itself stays away without developer mode.**
You see: `chrome.runtime.reload()` runs and the extension is gone. Do: developer mode has to be on
in that profile. And Playwright does not see the new service worker after such a reload: ask a page
of the extension.

**P92. With the same version number Chrome keeps the old service worker.**
You see: the new files are on the disk, the extension was reloaded, and the old worker answers. Do:
a version of its own for each copy (`harness/live.mjs` writes
`0.1.<month and day>.<hour and minute>`).

### What the browser tells

**P93. The browser keeps only the latest 100 reports.**
You see: a file that the policy of the page has stopped is in no report, although
`ReportingObserver` is asked with `buffered: true`. Why: the page has caused more than 100 of them,
and the older ones are gone. Do: when there are 100, take an address that nobody has said anything
about for stopped. It is not asked for, and nothing waits for it. When the browser loads the file
after all, its `load` event puts that right ("tries nothing when the browser has forgotten some of
the reports" in `tests/unit/engine/origins.test.ts`).

**P94. `await` on a promise of the page swallows its `unhandledrejection`.**
You see: a page calls `replace()` on a sheet that is not constructed, and its listener for unhandled
rejections hears nothing. Why: a promise that somebody waits for counts as handled. Do: wait only
for the promise of a constructed sheet. That of any other sheet is always rejected (`onSheet()` in
`src/hook/hook.ts`; "a page sees the same results, errors, promises and properties as without it" in
`tests/browser/hook.spec.ts`).

**P95. The curtain has to count as lifted when the engine rests.**
You see: a site has a dark and a light page. After the dark one the light one stays light. Why: the
site is known as dark, so the engine rests from the start. There is no verdict while the curtain is
down, and nobody had noted that it was gone. Do: work out in every state whether it is down
(`needsCurtain()` in `src/engine/curtain.ts`; "light and dark pages of one site, one after the
other" in `tests/e2e/native.spec.ts`). The scoring of all fixtures found this, no other test did.

**P96. An `@import` in a document that loads nothing has a sheet all the same.**
You see: a rule of a text that we have parsed ourselves looks as if the page had loaded what it
imports. Why: in a document made by `createHTMLDocument()` such a rule has a `styleSheet` object
too. Do: look at the sheet around the rule. Only one with an owner belongs to the page
(`isLoadedByPage()` in `src/engine/sheets.ts`).

### Work that the browser does for us

Found while looking for the reason why okdark doubled the layout time of notion.com. Measured in
Chromium 161, on a page with 1500 rows of text and a font file of its own.

**P97. A sheet with `@layer` that comes or goes has the whole page laid out again.**
You see: nothing on the page is new, and Chrome computes every style and lays out all of its text
once more. In a trace the reason is "Fonts changed". Why: the order of the cascade layers can be
another one now, and Chrome keeps nothing that depends on it, fonts included. What sets it off, and
what does not:

| Change in the list of a document                                              | Work for Chrome             |
| ----------------------------------------------------------------------------- | --------------------------- |
| a sheet with a layer is taken away, also from the end                         | all styles and all text     |
| a sheet with a layer comes in between two others                              | all styles and all text     |
| a sheet with a layer gets a new text (`replaceSync()`)                        | all styles and all text     |
| an `@layer` block is inserted into a sheet that is in the list                | all styles and all text     |
| a sheet with a layer is added at the very end                                 | only what its rules are for |
| `insertRule()` into a sheet that has a layer block already, or into the block | only what the rule is for   |
| any of these without a layer                                                  | only what the rules are for |

Do: no sheet of ours that comes and goes has a layer (the curtain had one). A mirror with layers
gets no new text: `patch()` in `src/engine/patch.ts` makes it equal to the new one rule by rule, up
to 200 000 characters. The sheet for attributes has to be in the first layer of the page, so it is
there as soon as that layer is known, with or without rules. The lists of shadow roots do not
matter. Not to be avoided: adopted sheets come after those of the page, so a new sheet of the page
with a layer is always one in between as soon as we have adopted anything. That is one full layout
for each time such sheets arrive. Test: "the text of a page is not laid out again for our sheets" in
`tests/e2e/layout.spec.ts`, which counts the layouts in a trace.

**P98. A question for one computed style can have the whole page laid out.**
You see: one `getComputedStyle()` of ours in an empty `about:blank` frame took 146 ms on notion.com.
Why: the browser has to know the size of the frame first, so it lays out the page around it. On a
page with container queries styles depend on sizes, and there every such question needs a layout,
`document.getAnimations()` too. Do: ask as rarely as possible, and everything at one time. Chrome's
own dark mode is asked for by the top frame only, which keeps the answer for the frames inside
(`chromeFlag`, RUNTIME.md section 2).

**P99. `checkVisibility()` without options looks into parts that `content-visibility` skips.**
You see: a picture far below the view is loaded, even one that the policy of the page has stopped.
Why: Chrome brings the style of the skipped element up to date to answer, and a new style loads its
pictures. When our world has asked, the policy of the page is not looked at (P68).
`getComputedStyle()` does the same. Do: `checkVisibility({ contentVisibilityAuto: true })`, which
says no for such an element and touches nothing (`isVisible()` in `src/engine/style.ts`). An element
can be hidden for another reason, though. To tell the two apart, go up to the first element that is
visible and ask that one for its `content-visibility` (`isSkipped()`). The way up is the one of the
layout: from an element to its slot, from a root to its host. Some skipped boxes are known to the
browser alone, those in a closed `<details>` and in a closed shadow root, so what is in there counts
as skipped. `getBoundingClientRect()` is no way around it: it lays the part out. The style of an
element without a box (`display: none`) loads nothing. Tests in `tests/e2e/requests.spec.ts`: "what
the browser has not laid out yet is not loaded for the extension", "nor what it skips in boxes that
only the browser knows".

## Found while building M6

Chromium 161, on real pages and on recordings of them.

**P100. A page that gives every element a transition fades to our colours.**
You see: booking.com hangs for 3 seconds for somebody who wants less motion. Why: many pages have
`* { transition-duration: 0.01ms !important }` in `prefers-reduced-motion`. That is a transition of
all properties for every element, so each colour that our sheets change starts one, thousands at a
time. It took 3054 ms, and 453 ms after the fix, which is the time of the page itself. Do: switch
all transitions off while our sheets come in: `adoptStill()` in `src/engine/style.ts` (RUNTIME.md,
section 5). Test: "our colours start no transition on a page where everything has one" in
`tests/e2e/keep.spec.ts`.

**P101. `document.elementsFromPoint()` does not look into shadow roots.**
You see: a button in a shadow root seems to lie on nothing, or on its host. Why: the list holds the
elements of the tree that was asked, and of a shadow root only its host. Do: ask the root of the
element, `element.getRootNode().elementsFromPoint()` (`src/engine/grounds.ts`).

**P102. A page that loads a sheet with `@layer` more than once pays for every change of any sheet.**
You see: every sheet that comes, goes or gets a rule costs a full pass of all styles and all text,
also one without a layer, and also without the extension. The start page of GitHub loads one file
with layers 4 times: a pass takes 60 ms there, and 150 to 155 ms with us (2091 elements). Why: P163.
It is more than the table of P97 says, which holds for sheets that stand once. Do: fewer changes.
Copies share one mirror (DECISIONS.md, D56), and the list is not written again for a sheet of ours
that goes by itself (`isQuiet()` in `src/engine/keep.ts`).

**P103. `requestIdleCallback()` never comes on a page that animates all the time.**
You see: nothing was stored for the start page of GitHub, painted without a graphics card. Why: each
frame takes all of its time, so the page is never idle. Do: a `timeout`, or
`scheduler.postTask(..., { priority: 'background' })`, which comes when nothing else waits
(`src/engine/cache.ts`).

**P104. `scheduler.yield()` goes on before a message that has arrived.**
You see: the answer of the worker is there, and the walk that it would save runs to its end. Why:
what follows a `yield()` goes before all other tasks of the page, messages too. Do: as long as an
answer is awaited, give way with `setTimeout()` (the slices in `src/engine/sheets.ts`). Test: "what
is stored can arrive while a long sheet is walked" in `tests/e2e/cache.spec.ts`.

**P105. `CompressionStream` knows `gzip`, `deflate` and `deflate-raw`, and nothing else.**
You see: a `TypeError` for `zstd` and for `br`. Do: `deflate-raw`, which has no header
(`src/engine/cache.ts`).

## Found while building M7

Chromium 161, on fixtures and real pages.

**P106. When a page uses `light-dark()`, what it shows now says nothing about its light look.**
You see: on MDN 159 links are dark blue on nearly black (2.13:1), and a button is black on it. Why:
our mirrors give every element a dark scheme, so the page shows the dark half of its own
`light-dark()`. White text on such a ground looked like a proof that the ground had been dark
before. So the link was kept with a light scheme (REWRITE-RULES.md R71), and showed the light half
of its own colour. Do: when a mirror holds a `light-dark()` of the page inside of ours, a computed
colour in `oklch()` counts as not known (`hasOwnHalves()` in `src/engine/sheets.ts`, `isHalf()` in
`src/engine/grounds.ts`). Test: the part `#box` of fixture F13.

**P107. At `DOMContentLoaded` a page can have no colours yet.**
You see: a dark page is taken for a light one, on every second visit. Why: the parser does not wait
for a style sheet when no script comes after it. So the document can be read to its end while the
sheet is on its way. Nothing is painted, and every computed style is the one of a page without
colours: black on white. Do: judge nothing as long as there was no first contentful paint and a
`<link>` in use has no `sheet`, and note that the look is owed (`isBare()` and `isDue` in
`src/engine/start.ts`). Test: "a dark page is not judged before its style sheet is there" in
`tests/e2e/native.spec.ts`.

**P108. A walk is not the moment in which our colours change.**
You see: pale buttons stay pale on a page that has become dark, on a second visit or beside a very
long style sheet. Why: the look at all buttons followed the number of walks. A mirror from the cache
needs no walk, and the walk of a long sheet begins long before its mirror is there. Do: count the
mirrors that are written (`work.mirrors`, `src/engine/keep.ts`). Tests: "what an earlier visit has
written for a sheet comes after the first look" and "a sheet that takes long to walk is there after
the first look" in `tests/e2e/keep.spec.ts`.

**P109. A computed style lists custom properties too, in an order that is another one on each
page.**
You see: 2 pages with the same styles differ when all their properties are compared one by one. Do:
compare sets of `name: value` (`everything()` in `tests/e2e/native.spec.ts`).

**P110. For Playwright every page can be seen.**
You see: `document.hidden` is `false` in a tab behind another one, also when it was opened with
`active: false`. So what the engine does in a hidden tab (`setTimeout()` in place of a frame) has no
test.

**P111. The text in a `textarea` has no box.**
You see: text in a field that lies on a picture is "not measured". Why: a range around its text node
has no rectangle. Do: take the box of the element (`harness/page.mjs`).

**P112. `seed * 1103515245` does not fit into a number of JavaScript.**
You see: a test on 20 000 random colours holds, and an even generator finds exceptions. Why: the
product is larger than 2^53, so its lowest bits are lost, and `& 0x7fffffff` keeps just those. The
row then repeats itself after 10 466 numbers. Do: `Math.imul(seed, 1103515245)`, as in
`tests/browser/gate-fuzz.ts`, or `seed * 48271 % 2147483647`, which fits. Every test has one of the
two since 29.12.2026. The old form is left in scripts of `research/spike`, which are history
(COLOR.md, section 8 says what that means for their numbers).

## Found with odd pages, the bench and the new popup

29.12.2026, Chromium 161.

**P113. A form has to be read through its prototype everywhere, and only once.**
You see: a page with an input named `parentElement` or `matches` stays light, and nothing says why.
`<input name="style">` lost the inline colours of its form after a `trim()`. Why: P67 was known, but
not every read went through `real()`. The inputs hide the members of the form in every world, also
in the isolated one. (`document` is different: there the browser leaves the names of elements out of
an isolated world, so `<img name="body">` does no harm.) Do: every read of a member of an element
that may be a form goes through `real()` (`src/engine/form.ts`). Not twice: `real(real(form))`
throws "Illegal invocation". And what it gives is good for reading members only: functions of the
browser such as `getComputedStyle()` get the element itself. Test: "a form that hides its members
behind its inputs is like any other form" in `tests/e2e/odd-pages.spec.ts`.

**P114. A `catch` that only cleans up hides the reason.**
You see: the page keeps its colours, the engine counts 0 errors, the icon has no mark, and the popup
says "Switching over" for good. Why: `readSettings().catch(stop)` took everything back and told
nobody. The read was fine, the error came from the first look at the page, which ran inside of it.
Do: count first, then decide (`fail()` in `src/engine/guard.ts`), and give every part of the start
an entry point of its own (RUNTIME.md, section 8). Test: "what cannot be read is counted, and the
rest of the page is dark" in `tests/e2e/odd-pages.spec.ts`.

**P115. A tab behind another one gets one animation frame in a second.**
You see: fixtures F47 and F55 have not finished their own animation after 9 s, and a page that
should be idle is not. Do: give each page a window of its own, `Target.createTarget` with
`newWindow` (`idle()` in `harness/bench/counted.mjs`).

**P116. A processor that has slept is slow for a while.**
You see: the same work takes 3.0 ms in most runs and 16.2 ms in some: 5 of 15 tries after 300 ms of
`setTimeout()`. Fixture F03 waits 300 ms for its sheet, and to draw its mirrors took 4 or 15 ms. Do:
no pause right before a part that is timed, or keep the processor busy for 30 ms first
(`harness/bench/source.mjs`, `harness/bench/pages.mjs`).

**P117. A trace leaves things out.**
You see: 2600 new inline colours cost 93 ms of our script and no style at all. Why: the browser was
still busy with the style when the recording was stopped, and a task that has not ended is missing.
Do: wait for one more frame, then stop (`nextFrame()` in `harness/bench/timed.mjs`). Two more things
to know when you read one: `FunctionCall` ends before the microtasks of the call, `v8.callFunction`
holds them. And a slice after `scheduler.yield()` has no address: there is only the `RunTask` with
its `BlinkScheduler_PerformMicrotaskCheckpoint` (`harness/bench/trace.mjs`).

**P118. Every rule for a `style` text is compared with every element that has one.**
You see: a page that gets 2600 new inline colours at once stands still for 0.7 to 0.9 s, and only
0.1 s of that is script. Why: each rule of the form `[style="..."]` is tried on every element that
has a `style` attribute, whatever the text in it is. Shorter slices of our own work would not help.
Do: fewer such rules (R41, DECISIONS.md D58). For colours that are all different nothing is built.
The same holds for many rules that end in one class: 1250 rules of the form `.c1.wide` on 5000
elements with `wide` cost 32 ms, and 58 with ours beside them. So a made-up style sheet for a
measurement gives every rule a class of its own.

**P119. In an animation a custom property jumps.**
You see: an animated `fill` goes from its first colour to its last one in the middle, in a drawing
that keeps or turns its paints. Why: a custom property without a type cannot be mixed, so the
browser changes it at half time. Each keyframe wrote the same helper with another value, and the
paint reads the helper. Do: each keyframe has helpers with names of their own, and all of them have
one value for the whole animation (REWRITE-RULES.md R37). Test: "a paint that fades in a drawing
does not jump" in `tests/e2e/odd-pages.spec.ts`.

**P120. The first `{` in the text of a rule need not open its block.**
You see: a page changes `@supports (content: "{a")` to `"{b"`, and its mirror keeps the old
condition. Why: `patch()` took the text up to the first `{` for the head of the rule, and a string
or an escaped name can hold one. Do: step over strings and escapes (`headOf()` in
`src/engine/patch.ts`). The text is the browser's own `cssText`, and nothing that is safe or not
depends on it, so this is no reading of the kind that P46 warns of. Test:
`tests/browser/patch.spec.ts`, 1500 random pairs of sheets.

**P121. The accessibility check does not see a drawing that is hidden from it.**
You see: axe finds nothing in the popup, whatever the words in it look like. Why: they stood in a
drawing that was `aria-hidden`, because the controls above it spoke. Do: letters that can be seen are
text of the control itself, as they are since D77. What has to stay a drawing needs a test of its own
for its contrast (`tests/unit/ui/inks.test.ts`).

**P122. `pnpm` installs again in a copy with a linked `node_modules`.**
You see: `pnpm exec` or `pnpm run` in a copy of the repository replaces the packages of the worktree
that the link leads to (pnpm 12). Do: call the program with node there,
`node node_modules/wxt/bin/wxt.mjs build`.

## Found with turned pages, grey lines and the options page

29.12.2026, Chromium 161.

**P123. A mirror can hide what the engine looks for.**
You see: on a page whose dark mode is one filter over everything the photos are negatives. Later the
page is right, but its fields are light. Why: our mirror takes that filter away, so with our sheets
in the page `getComputedStyle()` says `none`. The first time nobody knew that there was a filter.
The second time it was asked for after our sheets were back. Do: what tells how the page is without
us is asked for in one go, while our sheets are away (`measure()` in `src/engine/native.ts`). What
has to be known while they are there gets a mark of its own in the mirror (`--dm--turns`).

**P124. An init script of Playwright runs before `<html>` exists.**
You see: a test sets a class on `document.documentElement` in `addInitScript()`, and the page does
not have it. Why: on a real navigation the script runs before the parser has made the element. Do:
the test page does it with a script of its own in `<head>`, as real pages do
(`tests/e2e/native.spec.ts`).

**P125. One picture before and one after prove nothing on a page that changes by itself.**
You see: a tab in a dark bar is light with the new build and dark with the old one. Why: neither
build did it. 3 loads each gave light, dark, dark and dark, dark, dark: the page is another one from
load to load. Do: 3 loads with each build before a difference is called one. The test pages are for
the proof, real pages are for finding things.

**P126. A number that gets another meaning gets another name.**
You see: nothing in a test, but every line would be dim for a user who had moved the old dial. Why:
settings are kept over an update, and a stored `B1` of about 0.34 would be read as the new slope,
which is 0.9. Do: a new name, and `migrate()` drops the old one (`Params` in
`src/core/color/roles.ts`).

**P127. The same file can have another address at the next visit.**
You see: the second visit of youtube.com walks 39 763 rules again although everything was kept. The
first explanation was that its `<style>` texts are different each time. They are not. The address of
its main style sheet is another one, because it names the experiment that the visitor is in. Do:
compare the keys that were stored with those that were asked for, before a reason is written down.

**P128. `matrix()` with a zero in it cannot be mixed.**
You see: the stem of a small lever jumps on its way to the middle. Why: at the middle its length is
0, such a matrix has no inverse, and the browser gives up the transition. Do: a list of the same
functions on both sides, `rotate() scaleX()`. That goes through 0. The lever is gone since D77.

**P129. A press takes the focus away again.**
You see: a hand pulls on the band of darkness, and the arrow keys do nothing afterwards. Why:
`pointerdown` gave the focus to the input, and then `mousedown` on a part that cannot have it took it
from everything. Do: that part cancels `mousedown` (`src/ui/words/Band.tsx`).

**P130. The accessibility check does not see the ground that a pseudo element paints.**
You see: axe reports words that are easy to read. Why: it looks for the ground of a text with
`elementsFromPoint()`, which knows no pseudo elements, so it took the plate below. Do: a ground that
carries words is an element of its own.

**P131. What comes out from under a `clip-path` cannot be pressed at once.**
You see: a test presses a control that is just appearing, and nothing happens. Why: until the edge
has passed it, the point belongs to what lies below. Do: `hover()` first, which waits until the
element is the one under the point.

## Found by the review of the engine and with the faster walk

**P132. The text of a `<style>` does not say what is in it.**
You see: a `<style>` has the colours of another one, or those of the last visit. Why:
`insertRule()`, `deleteRule()` and `rule.style` change the rules and leave `textContent` as it was.
One that script has filled from the start has the text `''`. Do: no text, no key. The print comes
from the rules. An entry that script has edited loses its key, and what was kept for the next visit
is compared with the rules (RUNTIME.md, sections 6 and 12).

**P133. A question that is put to `html` gets the answer of the page.**
You see: on a page that was open before the extension came, okdark says that Chrome darkens pages by
itself, and does nothing. Why: the probe for Chrome's flag is a rule for `:root`. A page can have a
heavier rule for `html` with `!important`, or a transition, whose start value is read then (P31).
Do: 3 ids in the selector that no page has (P150), `transition: none`, and a test with pages that
are open already, not only with new ones.

**P134. A new field of the status does not arrive in the tests.**
You see: a test gets `undefined` for a field that the popup shows. Why: the report of a page is not
trusted, so `cleanProbe()` in `harness/probe.mjs` hands on only the fields and numbers that it
knows. Do: add the field there as well.

**P135. In a page the engine runs cold, and a warm profile shows other lines.**
You see: a function that costs nothing in a profile takes a large part of a first walk. Why: most of
the engine runs only a few times before the page is painted, so it is not optimised yet. Then
`const [l, c, h] = color` is dear, because it goes through the iterator of the array. And
`Array.from(cssRules)` asks the browser for the length again before every rule. Do: read by index
(`listOf()` in `src/engine/walker.ts`), and compare 2 versions with a new process for each round, in
turns.

## Found with the shapes on dark grounds

29.12.2026, Chromium 161. Rules and look: REWRITE-RULES.md, section 19; RUNTIME.md, section 16.

**P136. `insertRule()` takes one rule and throws when it gets two.**
You see: a real page turns light again a moment after it was dark. Why: the text for a kept part had
2 rules. Each look threw, and after 3 errors the engine gave up, as it should. The test pages did
not show it. Do: what belongs together is one rule with the others nested in it.
`tests/e2e/keep.spec.ts` fails now when a line of ours is in the console.

**P137. White text proves nothing on a page that has set no text colour.**
You see: the search button of a page is a white block for a moment while the page is loading. Why:
its first style sheet sets no text colour, so the text has the white of our dark scheme. That was
read as "light letters, so the ground was dark on the page too". Do: the text colour of the page
itself says nothing about a ground (`pageInk` in `src/engine/grounds.ts`).

**P138. A test that waits for a colour can be over before anything has happened.**
You see: `expect.poll()` on a colour passes with a build that does nothing. Why: the page has that
colour by itself. `rgb(41, 41, 41)` is also both, a white line after us and the `#292929` of a page.
Do: wait for something that only the engine can have done, and choose colours for the test page that
do not come out of ours.

**P139. `checkVisibility()` says no for `display: contents`, and what is in it is shown.**
You see: everything in such an element is left out of a look. Why: it has no box of its own. Do: ask
for `display` when the answer is no and the parent is shown, and go on with what is in it
(`isWrapper()` in `src/engine/grounds.ts`).

**P140. Every number of a DOMRect is a call into the browser.**
You see: a comparison of 300 boxes with 600 others takes longer than all questions for styles
together. Why: `left`, `top` and the others are getters. Do: copy what is read often into a plain
object once (`boxesOf()` in `src/engine/grounds.ts`).

**P141. An address in a page need not be one.**
You see: with `<link rel="stylesheet" href="https://">` in a page, what comes after it stays light.
Why: `new URL()` throws for it, and the rest of the batch was never reached. Do:
`URL.parse()`, which gives null. Test: "a link with an address that is none does not hide what comes
after it" in `tests/e2e/edits.spec.ts`.

**P142. A timer can come before the clock says that its time is over.**
You see: nothing, until it happens. On a page with a style sheet that never comes the curtain would
stay for good, about once in 200 loads (worked out, not seen on a page). Why: of 6000 timers of 1500
ms, 31 came 0.1 ms before `performance.now()` had moved by 1500. The end of the curtain asked that
clock, heard "not yet", and there was no second question. Do: give the timer 1 ms more, or do not
ask the clock at its end (`startCountdown()` in `src/engine/curtain.ts`,
`tests/unit/engine/curtain.test.ts`).

**P143. When the extension is gone, a message throws before there is a promise.**
You see: "Extension context invalidated." as an uncaught error of the page, although every
`sendMessage()` has a `.catch()`. Why: after the extension was removed or updated,
`chrome.runtime.sendMessage()` throws at once, and a `.catch()` behind it is never reached. Do: send
from an `async` function, which makes a rejected promise of it (`send()` in `src/engine/texts.ts`).

**P144. "After 3 errors" needs 3 occasions.**
You see: a page stays covered for good, and the status does not say that the engine has given up.
Why: every flush fails, but in a page where nothing happens there are only 2 of them. Do: ask of
each rule that counts what happens in a page where nothing moves, and give what must not stay an end
of its own (RUNTIME.md, section 3).

**P145. Before the first paint no transition starts.**
You see: a test for a page with slow colours passes, also with the protection taken out. Why: after
a normal load our mirrors are there before the first paint, and nothing fades. Do: let the page be
painted first and start the engine then, as when a site is switched on ("a light page whose colours
change slowly is light, and turns dark in one step" in `tests/e2e/native.spec.ts`).

**P146. Right after the installation the worker writes the settings once more.**
You see: a test saves settings of its own at once, and now and then they are lost. Why: `setUp()`
reads what is stored, checks it and writes it back. Do: wait until both content scripts are
registered, which comes after it. `launchWithExtension()` in `harness/extension.mjs` waits until
there are settings in the store.

**P147. A text of the page can be long enough to break a small piece of code.**
You see: a page stands still, or a `RangeError` stops the walk of a sheet. Why: `/^\d*\.?\d+$/`
tries every place where the digits can be parted: 20 000 digits with something wrong behind them
take 1.5 s, 40 000 take 6 s. And `Math.max(...list)` puts the whole list on the stack, which is full
between 120 000 and 130 000 entries (both in Node 26). Do: write patterns in which each part can
begin at one place only (`\d+(?:\.\d+)?|\.\d+`), and take `reduce()` for a list whose length the
page decides. Test: "is read fast, however long it is" in `tests/unit/rewrite/declarations.test.ts`.

**P148. After a write Chrome goes on with the room that it counted then.**
You see: a test sets the quota of an origin to 1 byte with `Storage.overrideQuotaForOrigin`, and
what the page stores is kept all the same. Why: Chrome does not count again right after a write. Do:
let the test with the full disk be the first one of its file, before anything was stored
(`tests/e2e/cache.spec.ts`).

## Found by the second review of the engine and with the pictures on dark grounds

**P149. A document refuses a constructed sheet of another one.**
You see: a page turns white after script has moved a component into an `<iframe>`. Why: the shadow
root goes to the other document with its host, and `adoptedStyleSheets` throws there for a sheet
that was made here. Every change in the page tried it again, and after 3 errors the engine gives up.
Do: compare `ownerDocument` where the roots are listed (`allRoots()` in `src/engine/engine.ts`). In
`reconcile()` alone it was not enough: a new button in the component had a rule written and adopted
on another way. Look at the root again when it comes back, because the move has taken its sheets.
Test: "a component that script moves into another document, and back again" in
`tests/e2e/edits.spec.ts`.

**P150. An id in `:not()` that is there for its weight can be the id of a page.**
You see: on a page with `<html id="a">` okdark says that Chrome darkens pages by itself, and does
nothing. Why: the probe was `:root:not(#a#a#a)`. So the rule fits nothing there, and the answer is a
colour of the page. Do: take a name that no page has (`#okdark`). Test: the page `named` in "what a
page does with its root is not taken for a browser that darkens pages" (`tests/e2e/edits.spec.ts`).

**P151. The ground of `body` is painted below everything, and `elementsFromPoint()` does not say so.**
You see: a page with a dark layer behind its text counts as light. Why: the layer has a negative
`z-index`, so `body` comes before it in the list. But the browser paints the ground of `body` on the
canvas, as long as `html` has none, and the layer covers it. Do: pass over `body` when `html` has no
ground of its own (`lightnessAt()` in `src/engine/native.ts`), and only then: a light root is seen
on both sides of a narrow dark `body`. Tests: the pages `edge-layer` and `below-8` in
`tests/e2e/native.spec.ts`.

**P152. A limit on how many texts are kept is no limit on how much.**
You see: nothing at first, but the memory of a page grows. Why: the text of a `style` or the address
of a picture can hold the whole picture, and a page can make a new one every second. 5000 texts of
100 KB are 500 MB. Do: count characters as well (`MOST_IDLE_LENGTH` in `src/engine/inline.ts`,
`MAX_TOKENS` in `src/engine/sheets.ts`). Worked out, not seen on a page.

**P153. A rule that names what is shown now is another one at the next look.**
You see: a picture in a kept button changes back and forth. Why: the rule was made from what the
button showed, and it changed what the button shows. Do: let the declaration hold both and set a
switch (DECISIONS.md D76).

**P154. To search a whole list for one answer is cheap once, and not for each element.**
You see: on the page F47 `sourcesOf()` takes 190 of 340 ms. Why: it went through all colours that
the page has, for each new element. Do: fill a map from the result to its sources at the time when
the colour is made (`makeRender()` in `src/core/template/slots.ts`).

**P155. A frame of the same site paints also when it is not shown, one of another site does not.**
You see: a test for "nothing is painted" in a frame with `display: none` finds that the frame gets
its animation frames. Do: load the frame from another site (`localhost` against `127.0.0.1`), as
"what the page removes while nothing is painted is let go" in `tests/e2e/keep.spec.ts` does.

**P156. A white button in a test page that touches the next part is taken for a tab.**
You see: a button does not keep its colours, and only in the test. Why: what goes on right above or
below in the same colour is a tab (REWRITE-RULES.md R72). Do: give the parts of the page some room.

**P157. 2 visits of one page with one build do not give the same bytes.**
You see: a comparison of 2 builds shows differences everywhere. Why: the number in a name like
`--dm--p7` follows the order in which the sheets were walked, and the rules for `style=""` follow
the script of the page. Do: compare 2 visits with the same build first, and take the numbers out.

**P158. The height of its light parts does not say how light a page is.**
You see: a dark site gets mirrors because of one light card far down (linear.app, 480 px of 8731).
Why: the heights of light parts were added up over the whole page, so a long page always had enough,
and a card counted as if it were as wide as the window. Do: ask how much of the area of one window
can be light (`isLightElsewhere()` in `src/engine/native.ts`). Test: the pages `cards` and `sidebar`
in "a dark page whose light parts are small, covered or not to be seen stays as it is"
(`tests/e2e/native.spec.ts`).

**P159. The number of things is no sign that one of them has changed.**
You see: a kept button is not looked at again after its picture was exchanged. Why: the sign for a
new look was how many pictures of ours there are, and one that takes the place of another does not
change that. Do: count the changes (`picturesShown()` in `src/engine/images.ts`). Worked out, not
seen on a page.

**P160. A rule for exactly these classes is gone with the first click.**
You see: the yellow button of a shop turns brown when it is pressed. Why: the rule that keeps it is
for `a[class="btn yellow"]`, and script adds a class for the press. Do: note which names stand in
such rules, and look at an element whose class was one of them, before the next paint if no such
look was just made (`pin()` in `src/engine/keep.ts`). The other way round it is the same: a rule for
what is on `.dark.loading` is gone when `loading` goes, so the names in such paths are noted as well
(`loose` in `src/engine/places.ts`). Tests: "a button or a line that script gives one more class"
and "a dark part that loses one of its classes" in `tests/e2e/keep.spec.ts`.

**P161. A look right after our own sheets reads the start of a fade.**
You see: the white button on a dark header stays dark, on some loads and not on others. Why: our
sheets set off every transition of a page. When the curtain goes, a header with a `transition` moves
from the colour of the curtain to its own, and `getComputedStyle()` gives `#121212` in that frame.
The look finds a ground that is ours, chooses no rule, and nothing asks again. Do: ask
`getAnimations()` once for each root and read the last keyframe of what is running (`readFades()`
and `styleOf()` in `src/engine/style.ts`), again in every turn of a look. Never end the transitions
with `finish()`: the page would hear its `transitionend` too early, and a fade of its own that has
just begun would jump. Tests: "a white button on a dark part that shows its changes slowly" and "a
fade of the page goes on while everything is looked at" in `tests/e2e/keep.spec.ts`.

**P162. A recorded page does not answer the worker of the extension.**
You see: on a recording of the start page of GitHub 11 043 rules are walked on every visit, also on
the second. Why: `context.route()` of Playwright does not see the requests of a service worker. So
the texts that the worker fetches never come: 6 large sheets that lose shorthands stay incomplete,
and what is incomplete is not kept. Do: set `PW_EXPERIMENTAL_SERVICE_WORKER_NETWORK_EVENTS=1` and
`serviceWorkers: 'allow'`. With that the second visit walks 2046.

**P163. The same layered style sheet twice in a page: every change of any sheet styles all of it again.**
You see: on the start page of GitHub each new rule of ours costs about 190 ms, whatever is in it. In
a trace every style pass has all 2091 elements and every layout all boxes. Why: a fault of Chrome
(seen in 161). When a document has the same CSS twice, 2 `<link>` with one address or 2 `<style>`
with equal text, and there is a `@layer` in it, the browser takes the layers for changed after every
change. A new sheet, one rule, one declaration, `disabled`: it is all the same, and a rule that fits
nothing is enough. The same sheet at 2 addresses does not do it, nor does a copy without a layer. A
change in a shadow root costs the document nothing. Do: count the passes and not only the time
(`RecalcStyleCount`, or `elementCount` of `UpdateLayoutTree` in a trace). Put the changes of one
moment together, and take nothing away by a timer of its own. Test: `tests/e2e/passes.spec.ts`.

## Found with the words and the pen

30.12.2026, Chromium 161.

**P164. A low `<body>` paints the whole window, and `elementsFromPoint()` does not name it.**
You see: the popup is white over a page that is beige down to the last pixel. Why: the background of
`body` goes to the canvas, but its box ends where its content ends. A point below it has only `html`,
which is clear. Do: after the elements at a point ask `html` and `body` as well (`groundInView()` in
`src/ui/api.ts`). Test: "the popup has the colour that the page has, on the way there and back" in
`tests/e2e/whole.spec.ts`.

**P165. After `focus({ focusVisible: false })` no key brings the ring back.**
You see: a hand sets the darkness, the arrow keys go on from there, and nothing shows what has the
focus. Why: the browser has been told not to show it, and that holds until the focus goes away. On a
native control the first key brings it. Do: at the first key `blur()` and
`focus({ focusVisible: true })` (`giveKeys()` in `src/ui/words/Band.tsx`).

**P166. With a view transition a press has no effect until the next frame.**
You see: `check()` of Playwright fails with "Clicking the checkbox did not change its state". Why: the
browser takes a picture of the old state first and calls the update after it. Do: in a test
`click()`, then wait for the state. In the page `flushSync()` in the update, or else the new state is
not in the second picture (`sweep()` in `src/ui/words/paper.ts`).

**P167. `:is()` is as heavy as the heaviest thing in it.**
You see: the other choices of a row never come out under the hand. Why: the rule that hides them had
an `:is()` with an attribute and a pseudo class in one of its places, so it weighed more than the one
for `:hover`, whichever of them fitted. Do: say in the hiding rule when it does not hold,
`li:not(:hover, :focus-within)`, and there is only one rule (`src/ui/words/options/sites.css`).

**P168. With the fake engine of `ui.spec.ts` an answer is there at once, with the real one it is not.**
You see: the pen writes its "ok" in every UI test, and in a real browser it stands there finished. Why:
where a site was off, the engine has to start first. The popup shows no sign for that moment, the pen
was unmounted, and the next one took itself for the one that is there when the popup opens. Do: `Pen`
stays mounted and gets `null` for "no sign yet". What can only be seen while the popup waits for the
page is tested with the real engine: "the pen writes its sign also when the engine has to start first"
in `tests/e2e/whole.spec.ts`.

**P169. A rule for `:active-view-transition` is easily too light.**
You see: the words fade into their colours on the new paper, although a rule stops every transition
while the blind moves. Why: `:active-view-transition label` weighs as much as `.words label`, and the
sheet of the words comes later. Do: `:root:active-view-transition *` (`src/ui/words/tokens.css`).
Test: "has the words in their colours as soon as the new paper is there" in `tests/e2e/ui.spec.ts`.
