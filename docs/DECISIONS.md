# Decisions

Each entry: what was decided, the evidence, what was rejected. Evidence scripts are in
`research/spike/`, numbers in `research/README.md`. Add new entries at the end and never rewrite an
old one: supersede it with a new entry that names it.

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
text without touching CSSOM (REWRITE-RULES.md, section 13). Measured motivation: on a 532 KB CSS
page the CSSOM reads cost about 86 ms, parsing the finished 188 KB mirror 8 ms.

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
- **Per declaration inline rules.** `[style^="color: red"], [style*=";color: red"]` style selectors
  would replace exact-text rules for volatile or very long inline styles.
- **Settings sync** between machines (chunked `storage.sync` or export and import of a file).
- **`contrast-color()`** once it is usable in Chrome, for text on variable backgrounds.
