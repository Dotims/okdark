# Decisions

Each entry: what was decided, the evidence, what was rejected. Evidence scripts are in
`research/spike/`, numbers in `research/README.md`. Add new entries at the end and never rewrite an
old one: supersede it with a new entry that names it.

"Designed, not run" and "Open" in an entry are the state of the day it was written. What is built is
in STATUS.md. D33 and later were made while building M0 to M8 and after it: their evidence is the
code, the named tests and the section "Numbers" of STATUS.md.

## D1. Write a new engine, do not fork Dark Reader

Dark Reader 4.9.138 (MIT) injects 377 KB into every frame, ships an 865 KB list of per-site fixes,
writes `<style>` nodes and `data-darkreader-*` attributes into the page, tracks variable values in
JavaScript and works in HSL. Every one of those is something we want gone, and together they are
its architecture. Its code stays a reference for edge cases, nothing is copied.

## D2. Mirror sheets in `adoptedStyleSheets`

Evidence: `extension-mechanics/`: a constructed sheet adopted from the isolated world at
`document_start` restyles the page, adds 0 nodes and 0 attributes, and works under
`style-src 'self'`.

Rejected:

- `<style>` nodes (Dark Reader): DOM writes, visible to page code and frameworks, need CSP care.
- editing the page's sheets in place: breaks page scripts that read their own rules, impossible for
  cross-origin sheets.
- `filter: invert()`: wrong for images, shadows and saturated colours. Kept only as a manual
  fallback mode (D20).
- Chrome's built-in force dark as the product: no per-site control (P15), no control of colours.

## D3. OKLCH, with per channel clipping

HSL lightness is not perceptual: `hsl(60 100% 50%)` (yellow) and `hsl(240 100% 50%)` (blue) have
the same L and very different brightness. OKLCH lets one formula treat all hues alike, and it is
the space CSS relative colours can compute in. Clipping is per channel because Chrome does that,
and JavaScript must match it (`js-vs-browser.mjs`: at most 1/255 difference on 4527 cases).

## D4. Role transforms with identity zones

`bg` darkens only what is lighter than a ceiling, `fg` lifts only what is darker than a floor.
Dark backgrounds and light text map to themselves, exactly. That makes dark sections, dark sites
and white-on-colour buttons come out right without knowing any context.

Rejected: inverting lightness (`L' = 1 - L`). It turns white button labels dark and dark headers
light, and then needs context analysis to undo the damage.

Cost of the choice: no formula that treats colours one at a time can guarantee the contrast of an
arbitrary pair (COLOR.md, section 8).

## D5. The browser computes variable dependent colours

`oklch(from var(--x) ...)` is evaluated by the browser for whatever `--x` holds on that element.
We never read, track or re-resolve variable values, which is the part of Dark Reader that is both
slow and wrong on dynamic pages.

## D6. Plain companion properties next to every colour variable

Measured cost of changing one root variable on a page with 6000 uses (baseline without us 77 to
88 ms):

| Approach                                           | Recalc        |
| -------------------------------------------------- | ------------- |
| relative colour at every use                       | 425 to 432 ms |
| companions registered with `@property`             | 367 ms        |
| plain companions, relative colour only as fallback | 233 ms        |

With realistic sharing of variables: 22 ms without us, 29.5 ms with plain companions.
`@function` made a full style recalc 14 to 20 times slower than literals and is not used anywhere.

The price, accepted (**verified** sizes: `research/README.md`, "Mirror size and parse cost").
Every custom property that holds a colour gets 3 companions, and a `var()` use carries its
fallback (D5). So on pages built from CSS variables (github.com, tailwindcss.com) okdark's sheets
are about twice the size of the page's own CSS: 2.04 and 2.12 times. A sheet of definitions alone
grows about 6 times. That is the price of a design that needs no recalculation work at run time.
A design that would shrink it, companions only for the roles a variable is used in, needs a pass
over all sheets of a page. That breaks "a template is a function of one sheet's text", which is
what the cache keys on (REWRITE-RULES.md section 13). It is not planned. The budget for the
mirror text is set for this design: at most 2.5 times the source CSS of a page (section 9 of
PLAN.md).

## D7. Literals are written as `rgb()`

Computed colours stay in the legacy serialisation that page scripts expect (P7).

## D8. No per-site fix list

A list is unbounded maintenance and hides engine bugs. The product has modes per site that the
user sets, and a fixture for every general bug.

## D9. Content scripts are registered at runtime

`chrome.scripting.registerContentScripts` with `excludeMatches` built from the site list: a site
that is switched off gets no script at all. A static manifest entry would run on every page and
then decide to do nothing.

## D10. Curtain first, then a storage read, no service worker on the start path

Evidence: storage read 5 to 124 ms, worker round trip 5 to 131 ms, both asynchronous. The curtain
is adopted synchronously, so a slow read cannot cause a white frame.

## D11. Cache in IndexedDB behind the service worker, keyed by `sender.origin`

The engine runs in the page's renderer. If that renderer is compromised, the attacker can call
every API a content script can. A cache in `chrome.storage.local` would let him write the cached
mirror for another origin, which is CSS injection into that origin (attribute selectors plus
`url()` can leak page data). With the worker as the only writer and the browser supplied
`sender.origin` as the only key, a compromised renderer can damage only its own origin's record.

Rejected: restricting `chrome.storage.local` to trusted contexts. It would also hide `settings`
from the engine and put the worker on the start path (D10).

Status: designed, built in M6. Until then nothing is cached.

## D12. A small MAIN world hook that sends payload-free events

CSSOM edits (`insertRule`), `adoptedStyleSheets` assignments and `attachShadow` cannot be observed
from the isolated world. Evidence: `extension-mechanics/` (events arrive synchronously, the hook
runs under a strict CSP).

Rejected: polling (violates "no work on an idle page"), ignoring these (styled-components, Emotion
and Lit would stay light).

## D13. Stack

TypeScript, WXT, React for popup and options, no framework in the engine, Vitest, Playwright, pnpm,
ESLint, Prettier (`singleQuote`, `printWidth: 100`). It is the stack of the owner's other
extension, so tooling knowledge carries over. Versions are pinned to what is current when M0 runs,
after reading the tools' current docs.

## D14. Default parameters `M 0.5`, `S 0.3`

The first spike values were `M 0.8`, `S 0.45`, picked by eye. A contrast study showed they made
text on vivid backgrounds worse: on the palette fixture 12 of 69 samples lost contrast and 5 fell
below 3. With `M 0.5`, `S 0.3`: 4 lost contrast, none below 3; on 60 000 random pairs none below 3
(before: 10%). Price: vivid mid-tone backgrounds get slightly darker (`#0d6efd` becomes
`rgb(4, 101, 239)`), secondary text gets slightly brighter. Full tables: COLOR.md, section 8.

## D15. Working name "okdark"

From OKLCH. No GitHub repository with that name existed on 28.12.2026. The name appears in
identifiers (`--dm*` properties are name neutral on purpose, events use `okdark:`). A rename before
the store listing is a search and replace.

## D16. Chrome only in v1

The design leans on `adoptedStyleSheets` from the isolated world, `chrome.dom.openOrClosedShadowRoot`
and MAIN world registration. Firefox needs different answers for each (see "Later").

## D17. Real sites are not in the automated suite

Bot checks and constant change make them useless as regression tests (P25). Fixtures plus
dogfooding instead.

## D18. Templates with open colour slots

The walker's output does not contain final colours, so a parameter change or a cache hit renders
text without touching CSSOM (REWRITE-RULES.md, section 13). Measured motivation at the time, with
the first prototype: on a 532 KB CSS page the CSSOM reads cost about 86 ms, parsing the finished
188 KB mirror 8 ms.

Today's numbers (**verified** with the reference engine, `research/README.md`, "Mirror size and
parse cost"). The first prototype wrote no companions and no fallbacks, so its mirror was about a
third of the source. The mirrors of the reference engine are 0.32 to 2.12 times the source CSS on
the 9 real pages, and parsing them takes 0.46 to 1.31 times the parse of the page's own CSS text.
On the github.com page the walk takes hundreds of milliseconds and the parse of the finished
mirrors 125 ms, 1.31 times the page's own parse. So the motivation holds: a cache hit still skips
the CSSOM walk. It is not as cheap as the first numbers said: on a page built from CSS variables a
repeat visit costs about one more parse of the page's CSS. The render of the templates comes on
top. It is designed, not built, so its share is not measured.

## D19. The curtain is uniform dark, not "hide the page"

Hiding (`visibility: hidden`) delays first content and looks like a slow site. A uniform dark page
with readable text is a better 100 ms.

## D20. Invert mode is manual

A filter based fallback exists for sites where smart mode fails, chosen by the user per site.
Automatic switching would need a trustworthy quality signal. The audit of M7 may provide it later.

## D21. Images come last

Text and UI colours are the daily pain. Images need fetching and pixel analysis and have their own
failure modes. M8, after the product is in daily use.

## D22. MIT licence, private repository until M9

## D23. A line colour is decided by the surface it is drawn on

A border, an outline, a column rule or the background of a thin shape gets its role from what is
under it. Equal to the surface: it continues the surface (`bg`). Equal to the block's own text
colour: ink (`fg`). On a surface that stays as it is: kept. A rotated pair of borders without a
background: ink. Everything else: a border (`bd`). The surface is read from the block itself, from
another block with the very same selector, or from the same sheet by cutting the selector back
towards its ancestors (REWRITE-RULES.md, R47 to R49).

Evidence: `research/spike/controls.mjs`, 23 marks of controls drawn with CSS (ticks, chevrons,
switches, tooltip arrows, carets). One role for every border: 14 acceptable. With the line rules
and the border role of D24: 21. The real pages of the spike still walk with 0 errors
(`research/README.md`).

Rejected:

- any mapping that looks at the colour alone: the same `#fff` is a hairline, a tick and an arrow;
- probing the page at run time (computed styles, hit testing) to see what is under a line. It
  costs layout, it cannot see states that are not showing (`:hover`, `:checked`), and it would
  make a template depend on the DOM instead of on the sheet text;
- an index across sheets. It would tie the template of one sheet to the text of another and break
  both the cache and the sharing of one walked sheet between shadow roots;
- "every variable that some rule uses as a background is a surface". Tailwind's palette variables
  serve borders and backgrounds alike. Kept in its place: the naming rule (`--*-bg`, `--surface`
  and so on), which follows a convention of authors, not a guess about use.

Price: a line whose surface the lookup cannot reach keeps role `bd` (limit L12), and the reference
walk got 7 to 22% slower.

## D24. Vivid borders follow the background role

The first border role inverted every colour. But vivid borders are not hairlines: they are button
rims, validation states, focus rings and accent lines, and they sit beside fills of the same
colour. Inverted, `#0d6efd` became `rgb(0, 67, 175)` beside a fill of `rgb(4, 101, 239)`.

Now the role blends from the inverted line (greys) to the background role (chroma 0.1 and more)
with the weight `min(1, C * BW)`, `BW = 10` (COLOR.md, section 4). The blend is linear in chroma,
so two nearly equal colours never land far apart. Of 152 046 sampled colours with a chroma of 0.1
or more, none is darker than its background role and 127 478 are identical to it
(`research/spike/invariants.mjs`).

Rejected earlier and still rejected: role `bg` for every border (black table borders vanish on a
dark page), role `fg` for every border (light grid lines glare).

## D25. Icons in `data:` URLs are recoloured, pictures are not

An SVG in a `data:` URL with at most 3 distinct paint colours is an icon and its paints are ink.
With more colours it is a picture and is left alone, like an `<img>`. So is a band whose `viewBox`
is more than 3 times longer than high: a divider or a wave. A `background-color` seen through a
mask is ink as well (REWRITE-RULES.md, R45 and R46). The first plan left every `data:` URL alone,
which kept Bootstrap's select arrow and close button dark on a dark page.

Inside an image `currentColor` is black, and so is a shape that names no paint. The page's text
colour does not reach into the image. So both become the ink of black: `currentColor` is replaced,
and a root tag without `fill` gets one (checks T36e and T36f).

Evidence: `research/spike/controls.mjs`, contrast before and after: select arrow 11.51 and 10.98,
check mark and radio dot on blue 4.5 and 5.11, close icon 21 and 15.29, mask icon 15.43 and 11.92.
A flag with more than 3 colours and a band of 1440 by 320 come out as they were drawn (checks T36d
and T36h).

Why a limit of 3 colours: an icon is drawn in one or two inks, a picture has a palette of its own,
and turning every paint of a picture into ink destroys it (the same reasoning as R44 for inline
SVG). Why a limit of 16 384 characters: the URL is decoded and encoded again during the walk.

Open: limits L11 (mask and colour in different rules) and L14 (a large decorative shape with at
most 3 colours and a near square `viewBox` is taken for an icon, and SVG files behind a normal URL
are not touched before M8).

Added after the review of 28.12.2026, inner contrast. When an icon has a dark paint and a pale
paint, the pale paints take role `bg` and everything else stays ink. Dark and pale are read from
the paints themselves: opaque literals with L below 0.6, and opaque literals with L 0.8 or more
and C below 0.05. `currentColor` and shapes that are black by default count as dark. A translucent
dark paint does not. Without a dark paint nothing flips, so a white tick stays white (checks T36i,
T36j, T36k, T36b).

Rejected:

- ink for every paint, which is what the rule did before: a dark badge with a white glyph came out
  as a light badge with a white glyph, and a white plate with a dark glyph as a white plate with a
  light glyph. Both are unreadable (PLAN.md, principle P1);
- leaving such icons alone: a dark body with a small pale detail would vanish on a dark page.

Added with it, masks. Paints inside a `<mask>` are luminance, not colour. They are not counted,
not classified and never rewritten. An SVG that holds a mask gets no `fill` on its root tag: the
shapes inside the mask would inherit it, and that would change what the mask hides (check T36l).

What the inner contrast rule does not see is part of limit L14: default black behind a `<g fill>`
or a `<style>` element, outer shapes without a paint in an SVG with a mask, and a pale glyph with
a dark outline on a surface that stays dark.

## D26. The curtain may return until first contentful paint, blocked sheets are fetched at discovery

The first plan removed the curtain once and never put it back, and it asked for the text of an
unreadable cross-origin sheet only when that sheet had loaded. A slow cross-origin sheet that had
not loaded when the gate opened then met no curtain, and showed its original colours for the
length of our fetch.

Now (RUNTIME.md, sections 3 and 6):

- the curtain may come back while the document has had no first contentful paint and the hard cap
  has not passed. Before anything was painted a curtain cannot be seen as a blink;
- the text of a cross-origin `<link>` without a `crossorigin` attribute is requested as soon as
  the element is seen, in parallel with the browser's own load, and the sheet is `pending` from
  that moment.

Designed, not run. Fixtures F49 and F56 measure it in M4.

Rejected: disabling the page's sheet until its mirror is ready. That edits the page's style
sheets (principle P3).

Price: a cross-origin sheet that is found after first contentful paint still shows its original
colours for the time our fetch lags behind the browser's own load (RUNTIME.md, section 14).

## D27. Stored verdicts live in `chrome.storage.local` and are written through the worker

Native dark detection keeps one verdict per host (RUNTIME.md, section 10). The verdicts are a key
of their own, `verdicts`, in `chrome.storage.local`, and the gate reads them in the same call as
`settings`. The engine does not write the key. It sends `verdict.put`, and the worker writes
under the hostname of `sender.origin`. One writer means one place for the cap of 500 hosts, and no
lost update when two tabs finish at the same time.

Rejected:

- in the cache record, as the first plan said. The cache sits behind an asynchronous round trip
  to the worker (5 to 131 ms measured), which the gate must not wait for. It would also make
  detection (M7) depend on the cache (M6);
- in `settings`. That object holds what the user chose in the popup and the options page. A map
  that the engine fills for up to 500 hosts does not belong in it.

Consequence: a site that is known to be dark gets the curtain too, until the read returns (5 to
124 ms). It is dark like the page. Designed, not run.

## D28. Hook events are hints: a memo walk and `okdark:group`, no change detector

The first plan found a changed sheet by its rule count plus the identity of its two outermost
rules. That misses an insert inside a grouping rule (`@media`, `@supports`, `@layer`) and any edit
that keeps the count.

Now (RUNTIME.md, sections 6 and 9): a hook event says which sheet to look at, and that sheet is
walked again over its top-level rules with the memo from rule object to template text. A known
rule object costs one lookup, a new one is walked, a missing one drops out. An edit inside a
grouping rule keeps the top-level rule object, so the hook reports it with a separate event,
`okdark:group`, and the engine drops the memo entries of that sheet's at-rules before it walks.
Hints of one task are handled once, in a microtask.

Designed, not run. M4 tests it on F47, together with the assumption that Chrome keeps the identity
of rule wrappers across inserts.

Rejected: the change detector described above.

## D29. Inline style rules have zero specificity

R41 mirrors an inline style with a rule that carries `!important`. The selector was
`[style="..."]`, specificity (0,1,0). On the page a rule `.x { color: red !important }` beats an
inline `color`, so its mirror has to beat our rule. With equal specificity our rule, which comes
later, won.

Now the selector is `:where([style="..."])`, specificity zero. `!important` still beats the
element's own inline declaration, which is not important. Every mirrored page rule with
`!important` and a specificity above zero wins, as it does on the page.

Evidence: `research/spike/mechanisms.mjs`, check T14c. It failed with the bare attribute selector
and passes with `:where()`.

Open: a page rule with `!important` and zero specificity (`*`, `:where()`) loses to ours, because
ours comes later. Rare, accepted.

## D30. Page text never reaches a sheet unserialised

A mirror is one text that is parsed once. A piece of page text that ends a string or a block
inside it turns what follows into rules of ours, in a sheet that covers a whole document or shadow
root. The author of a style sheet gains nothing by that. The author of one attribute or one string
does: a mail shown in a webmail, a post with a sanitised `style` attribute, a CSS value that
passed a filter.

Decided: page text is never pasted into a sheet, and every block and every declaration is checked
at the moment it is written (REWRITE-RULES.md section 17, R50 to R55). A text that is refused is
not written and is counted (`unclosed`), and the document is shown as degraded. Product rule 8 of
`CLAUDE.md` forbids every other way.

It took 3 steps to get there. An automatic security review runs on every commit of this
repository. Each time its finding was first reproduced by a test, and then more holes of the same
class were looked for.

1. **Input gates.** The first review flagged 3 holes in the first reference engine, and 3 more
   were found. The fix sorted page text into 5 kinds and gave each kind one way into a sheet:
   strings through `cssString()`, custom property names escaped, source text found on a blanked
   copy, and a list of raw inputs that had to pass a gate `closed()` that counted brackets. Checks
   T46 to T51.
2. **Check what is written.** The second review flagged 1 hole in that engine: the name of a
   `var()` in text cut from the source was found with a split at the first comma, blind to quotes,
   and a probe element got `rgb(1, 2, 3)`. 4 more were found: `CSSPropertyRule.name` comes
   unescaped (an injection), a value that ends open inside `env()` swallowed the next inline rule,
   a keyframe block whose last custom property ends open was not mirrored, and a declaration that
   the browser had refused was recovered from the source text. The cause was the design: a list
   of raw inputs is never complete. The fix checks what is written, every block and every
   declaration, with a one-pass reading plus a hand-written exact reading of CSS tokens. Checks
   T52 to T55.
3. **The parser judges.** The third review flagged 1 hole in that engine: the exact reading
   disagreed with the browser. The cause was the design again: a model of the tokenizer. The fix
   has no model, and is D32. Check T56.

The invariant, held by 3 tests (REWRITE-RULES.md section 17, "How it is tested"): the parsed mirror
has exactly the rules the walker wrote, with the same selector texts, and nothing else.

Evidence (**verified**): `research/spike/mechanisms.mjs`, 118 of 118. The same page on the older
engines (`DM_ENGINE=/path/to/older/engine.js node mechanisms.mjs`): 102 on the first one, 112
after step 1, 116 after step 2. Among the failures of the first engine are real injections, where
an element that no page rule touches gets its colour from a rule that exists only inside page
text: an inline style with a form feed, a lost shorthand forged from inside a string, a custom
property name with escapes. Others are breakage: rules lost after a `url()` with an escaped
quote, an escape cut by `trim()`, a value that ends open.
`research/spike/fuzz-hostile.mjs` puts hostile text in 33 positions of a page: 24 000 cases, 0
failed. With 6000 cases it fails 1058 times on the first engine and 592 times after step 1. The 9
real pages keep every count, with `unclosed` 0. Cost: on the one page where it was measured, on a
busy machine, the output gate adds between a fifth and a third to a first walk. It is paid once
for each version of a sheet (D32, `research/README.md`, "Output safety", "Cost").

Rejected:

- building a mirror rule by rule with `insertRule`, which refuses a text that is more than one
  rule. One parse call per rule is judged too slow for a page with 17 000 rules (not measured),
  and text inside one rule can still add nested rules, which `insertRule` accepts;
- a check after parsing that the mirror has as many rules as the walker wrote, dropping the mirror
  otherwise. It is cheap, but a payload that adds one rule and swallows one passes it, and it
  would drop a whole mirror for a harmless parser difference. Not in v1. If the tests of M2 ever
  find a break that the writers of R55 cannot close, this is the next step.

## D31. Test runners never fetch for a page

The first `run-pages.mjs` (mode `poc`) and `profile-walk.mjs` asked the page for the URLs of its
style sheets, fetched each of them from Node and handed the bodies to a function in the page's main
world. They needed the texts for the lost shorthands (R25) and for cross-origin sheets, which the
product gets through its service worker. A hostile page could name any URL the machine can reach
(localhost, the home network) and replace that function to read the answers.

Decided: a test tool never fetches a URL that a page names, and never hands text to page script.

- The reference runners take what the browser itself loaded. `sheetBodies(page)` in
  `research/spike/_env.mjs` keeps the bodies of the page's style sheet responses (Playwright
  `response` events with resource type `stylesheet`, an ok status and content type `text/css`,
  keyed by the first and the final URL). `isolatedWorld(ctx, page)` runs the engine in an isolated
  world of the main frame through CDP (`Page.createIsolatedWorld`), like a content script. The
  engine and the sheet texts live there, out of reach of page script.
- In the product there is nothing to port. `pnpm sites` drives the built extension, and the
  extension gets its texts under the checks of ARCHITECTURE.md section 8. `pnpm tune` injects the
  engine bundle and hands it no sheet text at all, like `palette-tune.mjs`.

Evidence (**verified**): all 9 real pages give the same counts with the new runner as before
(rules, mirrored, line decisions, lost, recovered), 0 errors, 0 blocked. A walk in an isolated
world costs about 7% more than in the main world (`research/spike/bench-world.mjs`).

Rejected: the way of the first runners. It is recorded as PITFALLS.md P43.

## D32. The browser's parser judges page text

D30 needs one answer for every piece of page text: is it closed? Does a CSS parser that meets it
between two tokens read it to its end and stand where it began?

Decided: the engine does not model the CSS tokenizer. `sure(text)` is one pass that answers only
when every way of reading the text agrees that it is closed. For the rest the browser's own parser
is the judge: `judge(text, strict)` writes the text between 2 marks into one declaration of a
scratch `CSSStyleSheet` that is adopted nowhere, with a second rule behind it, and reads back
whether the value still ends at the second mark and the second rule is still there. The marks
carry a random name that is made once per engine start. Details and the browser facts behind
them: REWRITE-RULES.md R52. The writers that use it: R55.

Evidence (**verified**, Chrome for Testing 161):

- `research/spike/fuzz-gate.mjs` builds a sheet around random text the way the engine does, in 15
  contexts. Whenever the gate lets a text be written, the sheet must hold exactly the rules and
  declarations written around it. 750 000 texts (seeds 1, 2 and 3), half of them built around
  `url(`: 0 broke the sheet.
- `research/spike/fuzz-gate-mutants.mjs` takes one part out of the gate at a time: 15 mutants, 15
  caught.
- The parser is asked seldom. On the 9 real pages `asked` is 0. On the check page it is 4. In the
  hostile mix of the gate fuzz `sure()` answers about 9.6% of the texts alone.
- One question costs about 13 microseconds. On 24 saved github.com sheets the mirror text of the
  final engine is byte for byte the text of step 2, and no question is asked.
- The judge works in an isolated world, which is where a content script runs. The engine was
  evaluated in a world made with CDP `Page.createIsolatedWorld` on the check page: the same stats
  as in the main world (`unclosed` 4, `asked` 4), and the page's main world cannot see the gate or
  the random name. It also walks a real page there: tailwindcss.com, 2 sheets, 1360 KB of mirror
  in both worlds (`research/spike/bench-world.mjs`).

Rejected, each with what showed it:

- **A list of raw inputs that must pass a gate** (step 1 of D30). The list is never complete. The
  second review and the search after it found 5 holes that it did not cover: `env()`, the
  `cssText` of a keyframe, `CSSPropertyRule.name`, the name of a `var()`, a refused declaration
  recovered from the source (PITFALLS.md P44 and P45).
- **A hand-written exact reading of CSS tokens** (step 2 of D30). It disagreed with the browser 5
  times: `<!--` before `url(`, CR LF after a hex escape, `#url(`, a selector that starts with
  `@media`, U+0000 before `URL(`. A generator aimed at `url(` broke the sheet with 74 of 60 000
  texts in every context (PITFALLS.md P46).
- **Refuse everything `sure()` cannot decide.** It is safe and it drops real CSS. Before `sure()`
  let a lone `<` through, it left 47 media queries of 2 of the 9 pages undecided (39 on
  github.com, 8 on tailwindcss.com, such as `(width <= calc(-0.02px + 48rem))`), and it never
  decides a value with a `{}` block or a comment. With the judge behind it those are written.
- **Parse the text alone, or ask `CSS.supports`.** Neither can see text that ends open: the end of
  the file closes every string and bracket, so `CSS.supports('background', 'var(--x, "open')` is
  true (PITFALLS.md P48).
- **A fixed sentinel.** With a constant mark the text `x var(--kb)}k{}/*` passes the judge: the
  page writes the mark and the second rule itself (PITFALLS.md P47). A last backslash had to be
  refused for a like reason (P49).

Consequences (**designed**):

- The gate, the judge, the scratch sheet and the random name live only in the engine, so only in
  the isolated world. In the page's own world a script could replace `replaceSync`, `startsWith`
  or `crypto.getRandomValues` (ARCHITECTURE.md section 8).
- `src/core` stays free of the DOM: the gate takes the judge as a parameter, and the Node tests
  pass `() => false` (M2 task 1).
- A cached template was judged by the parser of the browser that built it, so a cache record is
  bound to the browser's major version as well as to the build (RUNTIME.md section 12).
- A port that "simplifies" the judge or makes the marks fixed reopens a hole. `pnpm test:gate`
  runs the gate fuzz and the mutants whenever the gate or the judge changes (TESTING.md).

Cost (**verified**, but only as a band: one page, a busy machine, `research/README.md`, "Output
safety", "Cost"). This gate was chosen for correctness, not for speed: the hand-written reader of
step 2 disagreed with the browser 5 times. On a github.com page with 17 556 rules the output gate
adds between a fifth and a third to a cold walk (+18.6%, +33.5% and +34.8% in 3 runs of
`research/spike/bench-gate.mjs`) and about a third to a warm one. The gate of step 2 was in the
same band (+19.0%, +21.5%, +30.9%). In 6 of 8 cold comparisons the walk of the final engine was
11 to 23% slower than the walk of step 2, and in 2 they were equal. So this gate may cost more
than the one it replaced on a first walk. It is not the parser: that page asks 0 questions. The
cost is paid once for each version of a sheet, because a cached template and a parameter change
need no new check (REWRITE-RULES.md section 13). On a calmer machine, measured in another way,
the whole first walk took 12.6 ms per 1000 rules with the first engine and 18.6 ms with the final
one. That is more than the band, and above the budget of PLAN.md section 9. M6 has to win that
back, and the budget does not move.

Open:

- The test that the second rule is still there is not proven needed. With it taken out the gate
  fuzz still finds no text that breaks a sheet, so it is not one of the 15 mutants. It is kept as
  a direct statement of what is asked.
- Why the walk of the final engine is slower than the walk of step 2 on most cold runs is not
  known.
- A memo of the answers of `sure()` by text took about half of the gate's cost away in 3 of 4
  runs. It is safe, because `sure()` is a pure function of its text. It is not in the reference
  engine. M6 builds it and keeps it only if a measurement on a quiet machine shows the gain
  (`docs/milestones/M6-performance.md`, task 2, PITFALLS.md P53).

## D33. The worker follows no redirect

The plan let `css.fetch` follow redirects and check `response.url` afterwards. By then the request
has been made: a public page could make the worker knock on an address inside the user's network
(PITFALLS.md P71). Now the worker asks with `redirect: 'manual'` and answers `redirect`. The engine
then asks for that sheet once itself, from inside the page and without credentials, where CORS and
the rules of the browser for private networks hold as for any request of the page.

Evidence: "follows no redirect: nothing is asked where it leads" in `tests/e2e/worker.spec.ts`,
`tests/unit/background/fetch-css.test.ts`.

Rejected: following step by step in the worker, with a check at every step. A redirect that is not
followed is an opaque response, which tells neither its status nor its target.

Price: a sheet behind a redirect whose server sends no CORS headers is not mirrored. It is counted
in `failed`. The request of the engine is not named in product rule 6 (STATUS.md, open question 9).

## D34. A drawing gets switches on its root

The plan knew two cases (R43 and R44 as first written): a `rect` behind everything is a background,
and an `svg` with more than 3 colours and a box above 64 px is a picture that gets no rules. Flags,
logos with a white glyph, codes to scan and the bars of a chart came out wrong. A paint cannot tell
what it belongs to, only the drawing as a whole can. Conditions with `:has()` at every paint were
measured too, and they are slow: 274 ms per full style recalculation against 36.5 ms without
(PITFALLS.md P60).

Now the engine looks at a drawing once. One rule on its root, which may hold `:has()`, sets
switches: `--dm--flip`, `--dm--mixed`, `--dm--keep`, `--dm--line`, `--dm--bar`. Every paint is ink
and holds its other colour behind a switch (REWRITE-RULES.md R43 and R44).

Evidence: the 4 pages of F26 with 56 probes, `tests/browser/attributes.spec.ts`.

Rejected: a class or an attribute on the root (product rule 1), and a list of shapes that make a
drawing a chart.

Price: these rules depend on what is in the document, so they are in the attributes sheet and never
in a cached or shared template. At most 100 elements of a drawing are looked at.

## D35. Only colours that are not vivid make a picture

Changes D25. "More than 3 colours is a picture" counted vivid colours too, so a logo in 4 bright
colours beside a black word was left alone and its black stayed on dark. Now:

- only colours that are not vivid count for the limit of 3;
- a vivid paint beside another colour keeps its colour, and an icon in one colour is ink, a vivid
  one too;
- a flag, a card and a code to scan on a plate are left alone, by the tests that inline drawings get
  (R43);
- on a surface in the colour of the text, pale paints go dark, because that surface is light on our
  page.

Evidence: `tests/unit/rewrite/svg-data.test.ts`, checks T36 to T36l.

Rejected: a higher limit. A picture in 4 greys has no more colours than such a logo.

What the rule still gets wrong is limit L14.

## D36. A mask in any rule makes the background ink

Closes limit L11 and changes D25, which saw a mask only in the block of the colour. Real pages keep
the two apart: the menu and search icons of Wikipedia and the chevron of MDN were dark on dark. Now
a block with a mask sets the switch `--dm--mask`, and every mirrored background colour is written as
a pair that listens to it (R46). A gradient or more than one layer as a mask only fades a surface
out and sets no switch.

Evidence: "the mask may come from another rule than the colour (R46)" in
`tests/unit/rewrite/declarations.test.ts`. 22 of 23 marks of F07 are right (21 before).

Rejected: a lookup of the mask in the same sheet, like the surface of a line (D23). The two rules
are often in different sheets, and the element is where they meet.

Price: mirrors are 5 to 14% larger. On a made-up page with 8000 elements and 4 background rules each
a full style recalculation takes 19.3 ms without a mirror, 37.7 ms with one declaration and 53.2 ms
with the pair. Idea for M6: write the pair only on pages that have such a mask.

## D37. Attribute rules sit in the first cascade layer of the page

Closes limit L15 and completes D29. A presentational attribute loses to every rule of the page. Zero
specificity gave its mirror the same place outside of layers, but a page rule inside a layer lost to
it. Now the whole attributes sheet is put into the layer that the page declares first, which loses
to everything (R42, `firstLayer()` in `src/engine/sheets.ts`).

Evidence: "the first cascade layer of a sheet is found" in `tests/browser/attributes.spec.ts`, and
F41, whose waiver is gone.

Rejected: a layer of our own. It would be declared after those of the page and win over them.

## D38. A faint colour keeps its look

A white highlight at 10% on a dark bar became black at 10% and disappeared. Now a background or a
line with an alpha of up to 30% keeps its colour (COLOR.md section 4). Inside gradients, shadows and
other values of several tokens the rule does not hold: a low alpha is one end of a fade there, and
its colour has to fit the other end.

Evidence: "a faint highlight stays, but not in a gradient or a shadow" in
`tests/unit/rewrite/declarations.test.ts`, probes of F12 and F20.

Rejected: a look at the surface below, as the line rules have it. A faint background is used over
anything, and its rule does not say over what.

Open: black films of 5 or 10% stay black, as product rule 3 asks, and cannot be seen on a dark page
(STATUS.md, open question 2).

## D39. The curtain is a layer, and hides pictures by their size

The built form of D19 and D26. Page rules with `!important` and more specificity shone through the
first curtain, and so did background pictures and `::before`. Now it is `@layer okdark` with
`!important`, which beats every important rule outside of layers (PITFALLS.md P57), it covers
`::before` and `::after`, and it sets `background-size: 0 0`, which hides a picture and still loads
it (P59).

Evidence: 0 light frames on F03, F49, F51 and F56/head. F56/late is only recorded: 0 as well.

Rejected: `background-image: none` (the load would start when the curtain goes), and a higher
specificity (there is always a page with more).

## D40. An edited sheet is followed by the identity of its rules

What became of D28. A hint of the hook still only says where to look. The engine keeps the list of
the rule objects of a sheet, compares it with the present one from both ends, walks what is new, and
makes the same changes in the mirror with `insertRule` and `deleteRule` (`src/engine/live.ts`). The
mirror is written anew when more than 50 rules and more than half of the sheet changed.

D28 kept the text of a rule by its object alone. That is not enough: the role of a line can depend
on another rule of the sheet (D23). So the engine also remembers which rules asked for which
surface, and walks those again when that surface comes, changes or goes. What D28 assumed is true:
Chrome keeps the identity of rule objects across inserts.

Evidence: 3600 random edits in `tests/browser/live.spec.ts`, each compared with a fresh walk. A
second test proves that the comparison can fail.

## D41. The harness counts what the extension can change

- _Light share_ without letters: light text is what a dark page should have (PITFALLS.md P76).
- _Light frames_ from the start of the engine on, and only where it runs. That the engine starts
  before the first script of the page is a test of its own (P77).
- _Engine time_ on the processor, judged only on a quiet machine (P73).

Rejected: higher thresholds. They would have let a white field of the same area pass.

## D42. The cache answers in two steps

Changes D11 and task 4 of M6. **Designed.** The plan sent the whole record of an origin to the page
in one answer, unless that takes more than 10 ms. The store is built (`src/background/cache-db.ts`),
and reading a record takes 27 to 43 ms for 1 MB of templates, 112 to 146 ms for 5 MB and 240 to 297
ms for 16 MB. So the first answer will hold only keys and fingerprints, and the page asks for the
templates that it uses.

Open: a template also depends on which custom properties earlier sheets of the document gave
companions to (REWRITE-RULES.md R17). A cached one must not lack a reset that the page needs
(RUNTIME.md section 12).

## D43. A picture is changed by showing a recoloured copy

Changes task 3 of M8, which had `filter` on an `<img>`. **Designed.** A filter treats every colour
of an image alike: with a dark word it also turns the bright mark beside it. A copy as a `data:` URL
can treat each paint for itself: an SVG file as text with the rules of R45, a bitmap in the service
worker. It is shown by `content` in a rule for the `<img>` and by the mirrored `background-image`,
so no node and no attribute changes.

Evidence for what is needed: 28 pages, STATUS.md, section "Images". Evidence for the way: the policy
test in the same section (**verified**) and PITFALLS.md P68.

Not built: a dark plate under the photo of a product, and a layer over an `<img>` under text (limits
L16 and L17).

## D44. A picture is shown as a recoloured copy, never turned by a filter

The built form of D43. A `filter` treats every colour of an image alike: with the black letters it
also turns the white ones on a coloured band, and the plate of a chart. In a copy every pixel, or
every paint of an SVG file, gets the colour of its job (REWRITE-RULES.md R62 to R66): dark ink
becomes light, a light plate is taken out, what lies on a coloured area stays. The copy is the value
of a custom property, which a rule for the `<img>` and the `background-image` of the mirror read
(R68). No node and no attribute changes. For a file that the page may not read D50 says otherwise.

Evidence: fixtures F61 and F62, `tests/unit/images/recolour.test.ts` ("white letters on a coloured
band stay white", "the ground between the bars of a chart is no sign on them"),
`tests/unit/images/svg.test.ts`.

Rejected: `filter: invert(1) hue-rotate(180deg)` on the `<img>`, which was task 3 of the first plan
of M8.

Price: a photo on a white plate keeps its plate (limit L17), and a photo that looks like a drawing
is recoloured (limit L22).

## D45. Pictures are judged by their pixels, in the service worker

Task 2 of M8 had three values for an image: how much of it is clear, how light it is on average and
how much of it is light. They do not tell a drawing from a photo, because a black product on white
and a black logo on white can have the same ones. And the two errors are not alike. A logo that is
left alone looks as without okdark, a photo in its negative is a new fault. So the pixels are looked
at one beside the other: noise, colours, plate, gaps, thin lines (R61). When that is done all pixels
are there anyway, so the new colours are made in the same step.

This runs in the service worker, where it takes no time from the page. The page does only what the
worker cannot: read a file of its own host, which may need the user to be signed in, and draw an SVG
file (PITFALLS.md P82). What may be asked for at all is decided in D49.

Evidence: `tests/unit/images/look.test.ts` (the pictures of the fixtures, drawings, codes to scan,
photos), `tests/e2e/images.spec.ts`, and how often each kind occurs on 28 pages (STATUS.md, section
"Images").

Not decided by the name of a file: it only says whether a file is worth a look (R60).

## D46. A light photo under text is mixed with black inside its own layer

Task 4 of M8 had a translucent dark gradient as one more layer in front of the photo. The lists for
size, position and repetition count from the first layer and often stand in other rules, so every
value would have moved on by one.
`-webkit-cross-fade(<photo>, linear-gradient(#000, #000), <share>)` is one image and stays one
layer. The share comes from the photo: as much black as it takes until light text can be read on its
light parts (R67).

Evidence: fixture F60, light share 89.07% before and 0% with okdark, with the text on the photo
measured from painted pixels. The function works in Chromium 161 and in Chrome 156, also inside
`image-set()` and in a list of layers (**verified**). The unprefixed `cross-fade()` does not.

Not done: the same for an `<img>` (limit L16), and one file that is used with and without text gets
the shade in both places (limit L28).

## D47. Work with pictures starts after `DOMContentLoaded`, while the browser is idle

The plan only said that this work is done while the page is idle. It does not wait for the event
`load`: that one comes after the slowest file of the page, and until then a black logo would not be
seen. After `DOMContentLoaded` the tree is there, and an idle callback comes when the browser has
nothing more urgent to do (after 1 s at the latest).

Evidence: 1 or 2 light frames on F60 and 4 or 5 on F62. They are reported and not judged, because a
picture can only be looked at after it has arrived, and by then it is shown (TESTING.md, section 4).

Rejected: keeping the curtain until the pictures are done. It would hide a page that can be read
already.

## D48. A filter of the page is read as a tone curve

A page turns its icons with `invert(1)`, `brightness(0) invert(1)` and other chains, because it
knows the colour of the icon. Copying the filter turns what the mirror has turned already. Leaving
out every filter with `invert()` in it is wrong as well: after `brightness(0)` alone everything is
black. So the chain is followed: what lightness comes out for dark, and what for light? One grey is
kept or turned until it is light, a turn is left out, everything else is copied (R58). Pictures are
not touched by mirrors, so on them the filter of the page stays.

Evidence: "a filter on a dark page (R58)" in `tests/unit/rewrite/filters.test.ts`, fixture F61/page
(icons made white, dark grey and black, a background, a drawing in the style sheet, an inline SVG
and a wrapper that are turned). The filters of 38 sites were read before the rule was written
(28.12.2026).

Not done: chains that are put together from variables, and keyframes that turn colours (limit L25).

## D49. The extension asks only for what the browser loads for the page itself

Supersedes the second point of D26. There the text of a closed style sheet was asked for as soon as
its element was seen, and the first form of M8 did the same for pictures. But the service worker
loads past the policy of the page and past every blocker. What the page had forbidden, or a blocker
had stopped, was loaded all the same, by us.

Now a file is asked for when it belongs to the page's own site, or when the browser has loaded
something from its origin for this document, and never when it was stopped (RUNTIME.md, section 6).
The sheet is `pending` from the moment it is seen, as in D26. Where nothing tells, one request in
the tab finds it out, which a blocker sees like any other.

Evidence: `tests/e2e/requests.spec.ts` (a policy, an engine that comes late, a second extension that
blocks), `tests/unit/engine/origins.test.ts`.

Rejected: such a request for what the sheet of another site imports. No element of the page and no
report tells whether the browser has loaded it, so the request could be the first one for a file
that the policy has stopped.

Price: the first closed sheet from an origin has its text one fetch later than the browser has it.
Before the first paint the curtain covers that, later its original colours are seen (RUNTIME.md,
section 14). Limits L34 and L35.

## D50. The page gets no copy of a picture that it may not read

Changes D44 for the files of other hosts that are not open to everybody. What our sheets show under
a `data:` or `blob:` address the page can read, from the sheet or from a computed style. So a copy
of such a file would hand it pixels that the browser keeps from it. These pictures are changed where
they are: turned by a filter, mixed with black, or left alone (R69).

How often: on 16 real pages 28 of 66 new pictures came from such a file, 20 of them in an `<img>`
and 8 in a background (28.12.2026).

Evidence: "the page gets no copy of a file that it may not read", "a filter for a background comes
with its elements and goes with its rule" and "an icon that the page itself has turned for a dark
bar stays light" in `tests/e2e/images.spec.ts`; "makes no copy of a file that the page may not read"
in `tests/unit/background/images.test.ts`.

Rejected: a copy for small icons only. It was in the code for one commit, and the page could read it
like any other.

Price: what D44 says about a filter is true here. It treats every colour alike, so white letters on
a coloured band are turned as well. A dark icon that shares its element with a text stays dark
(limit L32), and a filter belongs to a selector and not to a picture (limit L33).

## D51. Most pages are known to be light without a measure

The measure of RUNTIME.md, section 10 takes our sheets away and puts them back, so the browser works
out every style twice. But the mirrors know which colours of the page their own ones came from. A
ground that can only come from light colours, or a text that can only come from dark ones, says
enough, and nothing has to be switched off. Only what stays open is measured.

Evidence: on 30 real pages, with 94 looks in frames and 43 in the page itself, 133 of 137 were
answered from the mirrors, and none of them wrong (28.12.2026). `tests/e2e/native.spec.ts`; "names
the colours that a made one can come from" in `tests/unit/template/slots.test.ts`.

## D52. Pale greys keep their step in contrast, a black ground is for white only

Changes D4 for greys and pale tints, and D14 for the preset "oled". One straight line for every
colour cost a light page its structure. Lightness is even to the eye, but next to a dark ground the
same step in it gives less contrast than next to white, so panels, menus, chips, grey buttons and
alert boxes sank into the page. With a black ground it was worse: white and everything down to
`#ddd` came out black, and every fill 0.182 darker than on the default ground.

Now two more lines hold up what is pale. Right below white a surface keeps the step in contrast that
it had to white, and from there on it goes to the grey that stays. A ground that is darker than the
default one reaches only what is about white (COLOR.md, section 4).

Evidence, contrast of a surface to the ground:

| Surface   | on the light page | before | now  | black ground before | now  |
| --------- | ----------------- | ------ | ---- | ------------------- | ---- |
| `#f5f5f5` | 1.09              | 1.04   | 1.11 | 1.00                | 1.21 |
| `#eeeeee` | 1.16              | 1.07   | 1.22 | 1.00                | 1.25 |
| `#dddddd` | 1.36              | 1.15   | 1.36 | 1.01                | 1.35 |
| `#cccccc` | 1.61              | 1.27   | 1.48 | 1.02                | 1.48 |
| `#0d6efd` | 4.50              | 3.67   | 3.67 | 1.92                | 4.11 |

- What designers do: Bootstrap, Primer, Codex, Infima and Pico bring a dark theme of their own. It
  keeps 1.2 to 2.9 times the step that a surface has in their light theme (medians, read from their
  published style sheets). So to keep the step is the careful end of what is usual.
- On github.com, gov.pl, notion.com and ikea.com panels, menus and grey buttons can be told from the
  page again (pictures before and after, 29.12.2026).
- `tests/unit/color/invariants.test.ts` ("pale greys", "a black ground") and one test for each
  preset in `tests/browser/colour.spec.ts`. That one found a term that was missing in the CSS form
  of the black preset.
- 27 fixtures name exact colours, and 186 of them changed. The new ones were worked out from the
  colour on the light page and the formula, after the old formula had given all the old ones. None
  was copied from what the engine painted.

Rejected: the same for vivid colours. It was the first form, and dark text on them got harder to
read: in a sample of random pairs 48% fell below 4.5, 39% in a second try, 17% with the old line.
They stay on it.

Price:

- Dark text on a pale panel has a little less contrast: Bootstrap's on `#f8f9fa` 11.21, 11.64
  before.
- The vivid fills of the preset "oled" are no longer nearly black. White text on them reads as on
  the default ground, dark text too: 10.6% of the random pairs of COLOR.md, section 8 are below 4.5,
  where it was none.
- `research/spike/ref-engine.js` stays as it was, as history. Tests and tools that run it give it
  the formulas of the product first (`referenceEngine()` in `harness/reference.mjs`). So what is
  compared with it are the rules, and the colours have tests of their own.

## D53. Dark text shows where a picture is light, and an `<img>` is dimmed too

Changes the last point of D46, which left out the `<img>` because none of 28 pages had text on one.
apple.com has: a photo with a `#f5f5f7` ground, and dark text that stands beside the `<img>` in the
document and lies on it by its position. The text became light, on a light photo.

No style sheet says that a text lies on a picture. The boxes say it, but not whether the picture is
light there, and white text on a dark photo is fine as it is. The colour of the text says that:
whoever writes in a dark colour on a picture does it where the picture is light. So for a large
picture the engine looks for text that lies on it and was dark on the page, with nothing in between
(`src/engine/written.ts`, RUNTIME.md, section 15). Then the worker says how light the photo is, as
for a background, and the `<img>` gets `filter: brightness()` with the share of R67. The same look
finds the empty element behind a text, which is where many pages paint their photo.

Evidence: F60 has an `<img>` and an empty backdrop under dark text now, light share 90.47% before
and 0.00% with okdark; "a light photo gets darker where the page has dark text on it" in
`tests/e2e/images.spec.ts`. On apple.com the title and the line below it can be read again (picture
before and after, 29.12.2026).

Rejected:

- A shade for every light picture. It was the first form, and a light PNG that nobody writes on
  would have gone dark.
- To cut the white ground out of product photos (limit L17). A black product is gone on a dark
  ground, a white one cannot be cut out, and in a grid of products some would be cut and some not.

Price: the whole photo gets darker, on apple.com the phones in it too. Up to 5 times 40 pieces of
text are asked for their box for each large picture, once. The rule serves every `<img>` with the
same address (limit L28), and what the look does not find stays as it was (limit L16).

## D54. No sheet of ours that comes and goes has a cascade layer

Supersedes D39 on the layer of the curtain. With okdark layout took 2.6 to 3.4 times as long on
notion.com. A trace showed why: Chrome lays out all text again when a sheet with a layer leaves the
list, comes in between or gets a new text (PITFALLS.md P97). We did all three, with the curtain,
with the sheet for attributes and with the mirrors of sheets that have layers.

- The curtain has no layer. Its selector counts as 3 ids instead (RUNTIME.md, section 3).
- A mirror with layers is changed rule by rule (`src/engine/patch.ts`).
- The sheet for attributes, which needs its layer (D37), is there from the moment the layer is
  known, also without a rule.
- Only the top frame asks for Chrome's own dark mode. In a frame inside that question had the page
  around it laid out (P98).

Evidence: `tests/e2e/layout.spec.ts`, on a page with layers and a font of its own: at most 2 layouts
of the whole text, one while the font is missing and one with it. On notion.com 2 are left, and both
come from sheets with layers that the page itself adds late. No fixture has more light frames than
before.

D39 had rejected a higher specificity, because there is always a page with more. That is still true:
a page rule with `!important` and more than 3 ids shows its colour through the curtain. It is the
smaller price: one element for a moment on such a page, against a layout of the whole text on every
load (measured on pages with a font file of their own).

## D55. Every colour that we change stands beside the one of the page

Product rule 3 leaves a dark part of a light page as it is. A white button on it was made for that
ground, and it became as dark as the ground: on GitLab its contrast fell from 17.1 to 1.0. So what
stands on such a ground has to keep its colours, and which elements that are is known only when the
page is there, long after the mirrors were written.

Every colour of ours is therefore written as `light-dark(<the page's>,<ours>)` (REWRITE-RULES.md,
R70). All elements have a dark scheme, so ours is seen. One rule of ours that gives a part a light
scheme brings back all colours in it at once, also those of its states and of what is in it (R71).
Which parts: `src/engine/keep.ts` (RUNTIME.md, section 16).

Evidence: `tests/e2e/keep.spec.ts`, for example "the states of a kept button are the ones of the
page". The expected value of a button in F12 was changed to "same". Cost: 0.6 to 1 ms more for a
full style pass over 6000 elements. What the looks cost: STATUS.md, "Cost".

Other ways, not tried:

- To write the colours of the page into a rule for each kept part. It would have to repeat every
  rule of the page that is for the part, with its states, its pseudo-elements and its order.
- To leave the rules for such parts out of the mirror. A rule does not say what an element lies on,
  and the same class is used on light grounds too.

Price: the mirror text is longer (not measured for a whole page). A picture that we have changed and
a filter are no colours: they need a switch of their own (`--dm--keep`).

## D56. Copies of a sheet share one mirror

The start page of GitHub loads the same file with cascade layers 4 times. On such a page every
change of a sheet list has all styles and all text worked out again (PITFALLS.md P102), and the 3
copies were walked, rendered and adopted like any other sheet. Of sheets with the same rules only
the last one can win. So they have one mirror, and it stands once, at the place of the last copy
(RUNTIME.md, section 6).

A walk depends on one thing outside of its sheet: which names of variables have companions by then
(REWRITE-RULES.md, R17). So a walk notes the level that it knew for each name, and a copy that comes
when more is known is walked again.

Evidence: `tests/e2e/copies.spec.ts`. On that page, from a recording: the copies were about a
quarter of the time to the first paint, and the full style passes went from 15 to 17 down to 14. The
page alone has 6 to 7.

Rejected: to compare sheets by their address alone. Script can change one copy, and two sheets with
the same address can have different media.

## D57. The cache answers once, with packed templates

Supersedes D42, and is the built form of D11. D42 wanted 2 steps, first the keys and then the
templates that fit, because an answer with 5 MB takes 112 to 146 ms. Now a template is packed
(`deflate-raw`, then base64), and one answer holds the whole record of the origin.

Evidence, on the start page of GitHub (STATUS.md, "Cost"): its 6.8 MB of mirror text are 682 KB
when packed. An answer with 0.7 MB takes 17 to 21 ms, a small one 0.7 to 3 ms, and 58 to 69 ms when
the worker has to be started first. Packing takes about 102 ms, after the page has loaded. Unpacking
takes 22 to 27 ms, off the main thread. The second visit walks 42 to 150 rules in place of 33 663,
and the first paint comes after 428 to 468 ms in place of 800 to 872.

What was open in D42 is solved with the levels of D56: a kept template says for which level each
name was written, and a sheet is walked when this document knows more.

Rejected: a second question for each template that fits. It is one more way to the worker and back,
and the answer that it would save takes 21 ms.

Price: an origin with many pages gets the templates of all of them with every answer. The limit of 2
MB for one origin holds that down.

## D58. Inline styles with the same colours share a rule for the parts of their text

Every text of a `style` attribute had a rule of its own. Script that moves an element writes a new
text in each frame, and a page that puts a number beside a colour (`--i: 7; background: #eee`) has a
text for each element. A new rule is not cheap: on a page that loads a sheet with cascade layers
more than once every one of them costs a full pass of all styles (PITFALLS.md P102).

Now the first text with a set of our declarations gets a rule for exactly this text. When the same
declarations come with a second one, they get one rule for the parts of the text that they are from,
and it serves every text with these parts (REWRITE-RULES.md R41, RUNTIME.md section 7).

Evidence: `tests/e2e/inline.spec.ts`. An element that moves for 40 frames needs at most 2 rules, 50
elements with one colour and 50 widths need at most 2. Fixture F55. On the start page of GitHub,
from a recording, second visit: 9 to 10 full style passes (855 to 894 ms) in place of 12 (1220 ms).
The page alone has 5 (187 ms).

Rejected: rules for parts only. The browser looks for the text of every such rule in each `style=""`
of the page, while a whole text is one comparison. So there are at most 200 of them for a root. To
write one at the first text that script changes, and not at the second, was tried and made no
difference on that page.

Price: a part is found as text (limit L41). An element whose colour itself changes in every frame
still gets a rule for each text.

## D59. A light ground can be the edge of a dark page

Adds an exception to the verdict of RUNTIME.md, section 10. On the start page of linear.app `html`
and `body` are white, and all that is seen of them is a bar of 64 px and an edge of 8 px around a
frame that is dark all over. The ground alone made the verdict "light", so the page got mirrors, and
its light buttons became dark on their dark ground.

Now a light ground does not decide when the letters of `body` are light too and the page says that
it is only dark, with its `color-scheme`. Then the samples decide, as on a page with a dark ground.

Evidence, 29.12.2026:

- About 90 pages were looked at. No light page has light letters on `body`.
- Both builds judged 20 real pages. Only the start page of linear.app changed, from light to dark.
- "a dark page with a light edge around it, and light pages that begin with a dark part" in
  `tests/e2e/native.spec.ts`.

Rejected: to let the samples decide on every page. 10 of the light pages have at least 70% dark
samples in the first window, because they begin with a dark picture: gov.pl 0.76, booking.com 0.88,
nasa.gov 1.00.

Price: such a page keeps its own light edge. On linear.app that is the white bar, the edge and some
white cards, 9.7% of the first window. Before, the bar was dark, but 5 of 7 logos on the page could
not be seen. What is still not found: limits L42 and L43.

## D60. A page is judged when it has its colours, and covered when it turns light

Changes RUNTIME.md, sections 3 and 10. Fixtures F13 and F53 look at the moments in which a page goes
from "left alone" to "mirrored". There were 4 faults:

| What was seen                                                                           | Why                                                                                                    | Now                                                                                                                                                         |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a light page of a site that is known as dark was light until `DOMContentLoaded`         | the first look came only then                                                                          | such a page is looked at in every frame while it loads, and judged in the first one with a `body` and no awaited style sheet, so before anything is painted |
| a dark page got mirrors on every second visit, and the stored verdict changed each time | its style sheet came after `DOMContentLoaded`, so it was judged without its colours (PITFALLS.md P107) | nothing is judged while nothing is painted and a style sheet is awaited. A look that was skipped is made up for                                             |
| a page that turned light flashed for the length of its own transition, 4 frames in F53  | our first mirrors were adopted with the transitions on                                                 | they come with all transitions off (`adoptStill()`)                                                                                                         |
| a page that turned light with a style sheet of another origin was white for 266 ms      | the curtain never came back after the first paint                                                      | it comes back while a style sheet is awaited, for at most 1500 ms                                                                                           |

Evidence: "a light page of a site that is known as dark is not seen light while it loads" and the 5
tests after it in `tests/e2e/native.spec.ts`. On 3 visits every property of every element of F13 is
the same as without the engine, and visits 2 and 3 walk nothing. F53 has no light frame in either
direction.

The first fault most probably explains the one white frame that F12 had in some runs of the harness:
F11 is scored right before it on the same host and leaves the verdict "dark". That was not proven.

Price: when a page turns light and its style sheet is slow, it is one even dark for up to 1500 ms.

## D61. Another ground is for white only, also a lighter one

Completes D52, which said it for a ground that is darker than the default one. With the preset
"soft" every fill still moved with the ground, so dark text on vivid fills got harder to read: 21.6%
of the random pairs of COLOR.md, section 8 ended below 4.5 and 1.1% below 3.

Now `glow` is `0.182 - A` in both directions (COLOR.md, section 4). The default look and all vectors
are the same as before.

Evidence: "soft" is at 10.6% and 0% now, like the default preset. All presets hold the invariants of
the default one, and all of them pass on F02 to F10 (`--as=soft`: before, F07 and F10 failed).

Rejected: a flatter line for the black preset, whose pale greys have the steepest one. Below a slope
of 5.93 a pale panel would lose the step that it has to its ground (COLOR.md, section 7, number 5).

Price: only white, pale tints and the greys down to 96 tell "soft" from the default look.

## D62. What is kept for the next visit is long, and is told apart by a few declarations

Changes 2 details of D57 (RUNTIME.md, section 12).

- Kept is a sheet with a template of 1500 characters or more, and no longer one with 20 rules or
  more. A theme file is often one rule with hundreds of variables. It was walked on every visit.
- The print of a linked sheet holds of its first, middle and last rule the selector, the number of
  declarations and 3 of these, and no longer the whole text. To read these texts took 23 ms for the
  theme file of GitHub.

Evidence: a repository page on GitHub, second visit, first paint after 412 to 431 ms in place of 461
to 492. The page alone has 280. "a single rule with many variables is kept, and a change in it is
found" in `tests/e2e/cache.spec.ts`.

Tried on the same page and dropped again, because no time was won:

- names that are known at the time of the walk without the formula behind them
  (`var(--x--dmbg,<colour>)` in place of `var(--x--dmbg,<formula>)`);
- the declaration for a mask (R46) only where a mask is possible. The mirrors of GitHub get 5%
  smaller by it.

Price: an edit that the print does not see is found a little more often only when the page rests
(limit L40).

## D63. A frame has the state of the page that it is in

The site list is about the pages that somebody opens. A page and everything embedded in it are dark
together or light together (RUNTIME.md, section 13).

- An embed of a site that is on, in a page that is off, was right before: its engine asks for the
  host of the page and stops.
- An embed of a site that is off, or not on the list, in a page that is on got no script, because
  Chrome picks the frames by their own address. It stayed white. Now the engine around it asks, and
  the worker starts the scripts in the frames of the tab that have none. That took one message
  without a payload (`frames.start`) and no new permission.
- Scripts that are registered for every address, with the gate as the only judge, would do it
  without a message. But then every page that is off would run our code, and in list mode that is
  nearly every page (ARCHITECTURE.md, section 4).

Evidence: "a frame has the state of its page, whatever the list says about its own site" in
`tests/e2e/worker.spec.ts`.

Price: such a frame gets dark only after it has loaded, so it can be light for a moment. A frame
whose address is on, and that is sent on to a host that is off, is not noticed.

## D64. What the popup does is one thing, how it looks is another

`usePopup()` in `src/ui/popup.ts` knows the page, the state, the words for it and everything that
can be done. It names no colour and no element. `src/ui/dimmer/` is the look, and `main.tsx` puts
the two together. Why: the owner chooses between 4 looks by trying them (STATUS.md, open question
4), and another one takes its place with another folder.

Three things about this look are decided by numbers:

- **The dial has one mark for each grey that a white page can get:** 35, from `#222222` to
  `#000000`. The slider before had 251 places for the same greys, and the last 54 of them were all
  black. At the mark of a preset lies the exact value of the preset, so a preset stays one
  (`src/ui/dimmer/scale.ts`, `tests/unit/ui/scale.test.ts`).
- **The lever is stored when it is let go**, not on its way. Otherwise the page would flash through
  the mode in the middle.
- **Dial, lever and display share one loop of frames, and it ends when all of them rest.** Test: no
  frame in 400 ms at rest, also while a hand holds the dial still, and none at all for somebody who
  asked for less motion ("asks for no frame once everything rests" in `tests/e2e/ui.spec.ts`).

Price: 262 KB of script for the popup, of which React is most, and 12 KB for a font of its own.

## D65. The bench measures the page alone in the same browser

`pnpm bench` compares a page with okdark and without it. Both run in one browser with the extension
in it, on 2 kinds of hosts: on one of them okdark is switched off in its settings, so none of its
scripts is there (TESTING.md, section 8). Why: what is measured at another moment meets another
noise (PITFALLS.md P53).

- The longest task counts style and layout too, and not only our script. For 2600 new inline colours
  the script was 0.1 s and the style after it 0.7 s (P118). A number for the script alone would have
  hidden most of it.
- What was not measured is a miss. A bench that passes because it saw nothing says nothing.
- Each bench is shown to fail on an engine that breaks its budget (`tests/bench/controls.spec.mjs`).

Price: 5 to 8 minutes for all of it on the laptop. The page alone still has the extension's worker
in its browser.

## D66. A grey line is as clear as it was on the white page

Replaces one half of D24, the inverted line for greys and the blend. The other half stays: a vivid
line has the colour of the same fill.

The inverted line had a slope of 0.34. So pale lines came out too strong (`#eee` 1.36, where the
page had 1.16) and middle ones too weak (`#aaa` 1.78 for 2.32, `#888` 2.08 for 3.54). A white ring
on a white page became a frame (1.29), and a hairline of 10% black could hardly be seen (1.12 for
1.25). Now the role is `bg` with a floor that is as steep as contrast asks for (COLOR.md, section
4).

Evidence, 29.12.2026:

- Every grey up to 4.5:1 keeps its contrast within 7% on the default ground.
- On 19 real pages, 1617 borders below 4.5:1, weighted by their length: off by 2% on average, by 12%
  before (STATUS.md, "Lines before and after").
- All 23 marks of F07 are acceptable. The last waiver there is gone.
- On F02, F03, F07 and F12 the contrast of the texts and the share of light pixels are what they
  were.
- The CSS form got shorter: 201 characters behind the colour in place of 247, and 273 in place of
  363 for a colour with an alpha.

Rejected, with pictures of 8 pages each:

- Other values for the old formula. When the grey triangle of F07 gets 3:1 on a straight line, black
  lines get 12:1, and black table grids glare. A line that ends at 0.62 for black makes the pale
  ones stronger than they were.
- The floor without the chroma: vivid blue buttons get a lighter frame (`#0052cc` 2.75 to 4.39).
- The floor without the alpha: hairlines vanish.

A line that the page has written with `light-dark()` is copied. With the floor the frames of the
examples on MDN went from a dark grey of their own to `rgb(134, 134, 134)`.

Price: a dark line in a dark part that R48 does not find is lighter than before,
`rgb(134, 134, 134)` in place of `rgb(102, 102, 102)` for `#333`. A line that is drawn with a shadow
was not reached at first. Since `09b92f9` it counts as a line (REWRITE-RULES.md R28).

## D67. The pair rule and a fallback to the ground of the page are not built

2 candidates of the first plan (COLOR.md, section 8 and section 10, item 6). Both were built as
patches on 29.12.2026, measured and taken out:

| Candidate                                                                              | Engine    | Real pages                                                  | Test pages                    |
| -------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------- | ----------------------------- |
| pair rule: a literal text on a literal ground of the same rule is made lighter         | 528 bytes | 0 of 1014 rules on 19 pages, 0 of 14 465 texts on 6 of them | 2 of 260 rules, both in F10   |
| R48 finds no surface: the background that the sheet gives to `body`, `html` or `:root` | 50 bytes  | 0 of 743 borders on 6 pages                                 | the same numbers on 7 of them |

Why not keep them, they do no harm: the engine is over its budget, and what changes nothing on a
page cannot be shown to be right on one.

## D68. A page that turns all its colours around is dark by itself

Some pages make their dark mode with one filter over `html` and turn their pictures back with the
same filter. R58 took the filter of `html` away and left the one on the pictures, because it was
made for icons. Photos came out as negatives. Now such a page is measured as it is seen, counts as
dark, and is left alone (RUNTIME.md, section 10). Nothing of ours stays in it, not even
`color-scheme: dark`: that would make its fields light.

Evidence: "a page whose dark mode turns all its colours around, but not its pictures" in
`tests/e2e/native.spec.ts`, which looks at the painted photo while the page goes to its dark mode
and back, 2 times, and on 2 visits that begin with it.

Price: one more helper in the mirror of such a filter. A page that turns an element inside of `body`
is not found (limit L46).

## D69. The key of a text in the page holds a folder at most, and a long one is kept at once

Changes 2 details of D57 and D62 (RUNTIME.md, section 12).

- The key of a `<style>` had the full address of the page as soon as there was a `url(` in the text.
  So each article of a site had entries of its own, and the store of the extension knew which pages
  had been open. Now it has the folder of the page, and that only when an address in the text counts
  from there. Otherwise it has the site.
- A template of 30 000 characters or more is kept on the first visit. Shorter ones wait until they
  come a second time, as before, because some pages write another text each time.

Evidence: `tests/e2e/cache.spec.ts`. The gain on a real page is not measured. youtube.com, the page
that it was made for, turned out to have another reason for its slow second visit (PITFALLS.md
P127).

Price: a long text that never comes again takes up room until the limits of the store push it out.

## D70. The options page is the switchboard of the same device

Extends D64. What both pages know and do is in `popup.ts`, `site-list.ts` and `settings-notice.ts`,
and the look of both is in `src/ui/dimmer/`. A plate at the left holds what a hand uses. Beside it
is a display with what there is to read, on the ground that the settings give to a white page.

- **A site takes 36 px of height**, so 22 of them are in view in a window of 860 px. The search
  field stays above the names. The levers have no springs, because the list can have 500 rows.
- **A fader catches on the value of the preset** while a hand moves it, 3% of its way to both sides.
  The longest step is 2.5%, so without that the value could not be found again. The keys take every
  step.
- **The wheel over the dial scrolls the page** until the dial has been pressed once. In the popup,
  which does not scroll, it always turns the dial.
- **"Reset" asks first** and can be taken back.

Evidence: "options" in `tests/e2e/ui.spec.ts`, windows from 400 to 1600 px wide, with a scrollbar.

## D71. A page that Dark Reader has darkened is not remembered as dark

It is measured as dark, because it is dark, and is left alone as before. But what it would be
without the other extension cannot be seen. So no verdict is stored for the site, and the popup says
that both are on, in place of "Dark by itself, left as it is" (RUNTIME.md, section 10). Before, the
site was known as dark. The first visit after Dark Reader had been switched off began without the
curtain then, so it could be light for a moment.

## D72. A page does not wait for a style sheet whose mirror is known

Extends D57 (RUNTIME.md, sections 3 and 12). The rules of a sheet of another site cannot be read. On
the first visit the curtain waits for its text. On a later one the mirror is there, and the text
only says whether the sheet is still the same. That can be found out when the page is on the screen.

- A link whose mirror is known does not hold the curtain, not even until the browser has the file.
- The mirror is taken when the browser has the sheet, and not only at its `load` event. When it
  turns out that the file was stopped, the mirror goes again.
- The text is asked for in a task with the lowest priority.
- A short sheet that has lost a shorthand is kept too. Its text was fetched again on every visit,
  and the curtain waited for it.

Evidence, with a mark for everything that holds the curtain (29.12.2026, the build before): on 2
later visits of aws.amazon.com the curtain was down for 0.7 and 1.1 s, for the links of 13 sheets of
another site whose mirrors were known. On ikea.com the text of 4 short sheets was fetched again on
every visit, which took 100 to 270 ms each. Tests: "a page is not covered until a slow sheet comes
whose mirror is known" and "a short sheet is kept too when it has lost a shorthand" in
`tests/e2e/cache.spec.ts`. The first paint of these pages with the change is not measured yet.

Price: when such a sheet has changed since the last visit, the page is seen with the old mirror
until the text has been compared.

## D73. The cache does without the permission for unlimited storage

`unlimitedStorage` was in the manifest so that Chrome never empties the cache. It is out since
29.12.2026 (`2ee9b98`).

- The cache has a limit of its own, 64 MB. Without the permission an extension has the normal limits
  for storage, and Chrome can empty it under pressure, which
  [its docs](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies) call
  rare.
- What is lost then is time and nothing else: the next visit is a first visit.
- Every permission needs a reason in the store, and this one had the weakest.

Evidence: "what Chrome has no room for is not kept, and the page does not notice" in
`tests/e2e/cache.spec.ts`, where Chrome gives the extension 1 byte. When Chrome closes the database
itself, the worker opens it again with the next question (`onclose` in
`src/background/cache-db.ts`). For that there is no test.

## D74. A page is dark when its rest is dark too, and is looked at again when something comes into it

Changes RUNTIME.md, section 10. The verdict looked at the window alone, and a page that had been
left alone was looked at again only after a click, a navigation or a change of its theme. So 2 kinds
of light parts stayed light:

- white sections below a dark first screen;
- what comes later than the look after a click: a white app behind a splash screen, a white view
  whose style sheet needs 1 s.

Now the wide parts above and below the window have a say, and in native state an observer tells that
something has come. The parts are asked for their boxes, because `elementsFromPoint()` knows no
point outside of the window. Half the width and a quarter of the height are set by hand: that they
were tried on real pages is not on record.

Changed the same day (`56a80b3`). At first the light heights of the whole page were added up, and
half a window height was enough. So one light card far down made 2 dark sites light: 480 px on a
page of 8731 px, and 530 px on one of 13 377. The longer a page, the sooner it had enough. What
counts for the eye is one window: now half of the area of some window has to be light.

Evidence: 3 tests in `tests/e2e/native.spec.ts`. "a dark page with a light part further down, there
from the start or made later" and "a dark page that gets a light view some time after a click, or
after a splash screen" fail with the build before. "a dark page whose light parts are small, covered
or not to be seen stays as it is" keeps the rule from going too far.

Price: every look at a dark page asks up to 500 elements. How long that takes is not measured. A
dark page with a large light part is mirrored as a whole, so the lines and small steps of its dark
parts change too (as in limit L42). On a page that changes all the time, a light part can be seen
for up to 5 s before it is looked at.

## D75. What is drawn on a ground that stays is found by looking at the page

Goes on from D55 and closes limit L36. Until now only buttons kept their colours on a ground that
stays. A white line in a dark header, the dots of a slider, a label on a photo and a white logo went
dark with the rest.

The style sheets cannot tell. R47 and R48 leave a line alone when its own rule, or one with the same
selector, has a dark surface. What was still lost on real pages has its ground in another element,
and which one that is only the page knows. So the look of D55 has become wider: it walks over the
page once, asks one of each kind of elements what it paints, finds what every shape lies on, and
writes all rules together (RUNTIME.md, section 16; REWRITE-RULES.md, R76 to R78).

Only what is small is kept with its fill. A light panel, a card or a menu on a dark part stays ours,
because light areas are what the extension is there to remove.

Evidence: fixture F63, then with 31 probes, and `tests/e2e/keep.spec.ts`. What changed on real
pages, and where it does not work yet: STATUS.md, "Known defects".

Price: a look asks more than before, and a kind of elements that is mixed can be judged by its first
one alone. `engine.js` has grown by about 10 KB (STATUS.md, "Cost").

## D76. The mirror of a picture asks for the switch, no rule names a picture

On a ground that stays a picture of ours has to give way to the one of the page (REWRITE-RULES.md,
R79). Until `106ed99` a rule for a kept button took each picture of ours back by its name
(`--dm--p4: initial`), and the names were those that the look had found.

That had 2 faults. The next look saw the picture of the page there, so it wrote the same rule
without the name, and the picture of ours came back: it changed with every look. And a picture that
was ready after the look, or in a button that came later, was not named at all.

Now every declaration with such a picture holds both, and the switch chooses:
`if(style(--dm--keep):<theirs>;else:<ours>)` (R68). A rule sets the switch and knows nothing about
pictures.

Evidence: "pictures on a ground that stays are the ones of the page, also when they come later" and
"the picture in a kept button is the one of the page at every look" in `tests/e2e/keep.spec.ts`,
and 11 probes of fixture F63.

Price: each `url()` that can get another picture stands in the mirror twice, the one of the page and
the one that stands in for ours until it is there. The mirrors need `if()`, which Chrome has since
version 137. The lowest version of okdark is 140.

## D77. The popup is two words and a pen

Supersedes the look of D64 and all of D70. The first half of D64 stays: what the pages do is one
thing, how they look is another. The owner found the device with its dial, lever and keys
overcomplicated. He asked for something clear and clean that is pleasant and easy to use, and not
what every extension has (30.12.2026).

Both pages are a printed sheet that somebody has marked by hand. "dark" and "light" are the 2 large
words, one heavy and one thin, and they are the switch. A felt pen writes "ok" beside the one that is
so. It writes "?" when something is wrong, and nothing while a change is on its way. Everything else
that can be chosen is a word too, and what is chosen is underlined with the same pen. There are no
boxes, no shadows and no pictures. The toolbar icon is that "ok", in the colour of the pen where
okdark is at work and thin and grey where it is not.

- **2 choices in place of 3.** "Invert" is for a page that came out wrong. It stands with "check" and
  "copy report" behind "looks wrong?", and only while the page is dark.
- **On a page that is dark by itself the second word is "as is",** and it is the chosen one until
  somebody wants the page darkened. Before, the lever said "Smart" for such a page, and what could be
  done about it was on a key. "dark" stores `forceSmart` there and "as is" `leaveNative`
  (`setDark()` in `src/ui/popup.ts`).
- **The popup is printed on the colour of the page:** on the ground that the settings give to a white
  page, and where okdark does nothing on the page's own. That one is the ground that most of 9 points
  in view have (`groundInView()` in `src/ui/api.ts`). Where the words could not be read on it at 9:1,
  or the pen at 3:1, it is white or `#121212` (`ownPaper()` in `src/ui/inks.ts`).
- **The band at the edge has every dark side by side.** A press takes one of 3 names, a pull any of
  the 35 greys of D64. "contrast" has the ground of "dark", so for who has set it on the options page
  it stands in that place.
- **The dark comes down over the page like a blind,** in 340 ms, and goes up again. For somebody who
  asked for less motion the colours just change. At rest there is no frame.
- **The options page** has the same words, larger, for every site. A site is one line that says only
  how it is, and offers the rest to a hand or to the keys. What D70 says of the search field, of the
  faders and of "Reset" is as before.

Rejected: a third large word for "invert", which few pages need. A picture for the state: the word
says it. Tiles and switches with a round knob: every other extension has them.

Evidence: `tests/e2e/ui.spec.ts`, with a check for accessibility in 13 states of the popup and at 4
widths of the options page, "the popup has the colour that the page has, on the way there and back"
in `tests/e2e/whole.spec.ts`, and `tests/unit/ui`. The look has about 2 400 lines in 29 files, the one
before had 4 078 in 46.

Price: 249 KB of script for the popup, of which React is most, and 17 KB for the font (Archivo, cut
down to basic Latin). For one frame after a press the old state is still there, because the browser
takes a picture of it for the blind.

## Later (not planned in detail)

- **Firefox.** Shares `src/core`. Open points: attaching sheets from a content script (Xray
  wrappers around `adoptedStyleSheets`), closed shadow roots (`element.openOrClosedShadowRoot`
  exists there for extensions), MAIN world scripts (supported in recent versions).
- **Use the site's own dark theme when the OS is light.** Many sites ship
  `@media (prefers-color-scheme: dark)` rules. Re-emitting those rules without the media condition
  would give the site's designed dark theme instead of ours (Dark Reader issue #1327 asks for this).
  Needs a decision rule for "is this a complete theme".
- **Tint.** Warm or cool neutrals need the OKLab form of the CSS expression (`oklab(from X ...)`
  with offsets on `a` and `b`).
- **Settings sync** between machines (chunked `storage.sync` or export and import of a file).
- **`contrast-color()`** once it is usable in Chrome, for text on variable backgrounds.
