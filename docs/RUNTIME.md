# Runtime

What the engine does in a page, in time order. Each mechanism is marked **verified** (it ran in the
spike, see `research/README.md`) or **designed** (reasoned, must be proven by its milestone).

## 1. Timeline of one frame

```
document_start
  hook script installs its wrappers (MAIN world)                         section 9
  engine starts (ISOLATED world)
    bail-outs                                                            section 2
    curtain sheet adopted, synchronously                                 section 3
    observers and listeners start, they only queue                       section 5
    gate: read settings and verdicts (async)                             section 4
gate opens
    mode off      -> remove curtain, stop everything
    mode invert   -> invert sheet, remove curtain                        section 11
    mode smart    -> output gate made, base sheet, reconcile every root  sections 5 to 8
    cache answer (M6) may arrive now or later                            section 12
sheets load, DOM grows, page scripts add styles
    every change -> reconcile, before the next paint
curtain removed when no sheet of the document is pending                 section 3
after DOMContentLoaded
    native dark check (M7)                                               section 10
idle
    cache write, revalidation (M6), image work (M8)
```

Nothing runs on a timer. Work happens only in response to an event (principle P5).

## 2. Bail-outs (designed)

Checked synchronously, first thing. If any holds, the engine does nothing in this frame:

- `document.contentType` is not `text/html`, `application/xhtml+xml`, `text/plain`,
  `application/json` or `text/xml`. Chrome's own viewers for images, video, audio and PDF are left
  alone, and so is an SVG file opened in a tab (it is a picture).
- `matchMedia('(forced-colors: active)').matches` (the user has an OS high contrast theme).
- Chrome's own "Auto Dark Mode for Web Contents" flag is on. It darkens pages by itself. Whether a
  page can opt out depends on the Chrome version (**verified**, `research/spike/chrome-flag.mjs`).
  Chrome 156: nothing opts out. Chrome for Testing 161: an element with
  `color-scheme: only light` is left alone, `<meta name="color-scheme" content="only light">`
  frees the elements that have no `color-scheme` of their own, and `:root{color-scheme:only light}`
  in a style sheet does not free the elements inside. No opt-out works in both, so the engine does
  not try one: it detects the flag and stands down.
  Detection: with the flag on, an element styled `background-color: canvas; color-scheme: light`
  computes to `rgb(18, 18, 18)` instead of `rgb(255, 255, 255)` (**verified** on a probe element,
  in both versions).
  The engine may not add a probe element, so it does the same on the root (designed): adopt a
  scratch sheet `:root{background-color:canvas!important;color-scheme:light!important}`, read
  `getComputedStyle(document.documentElement).backgroundColor`, drop the sheet, all in one task at
  `document_start` when the DOM is still empty. Report "Chrome flag on" in the status so the popup
  can tell the user to turn one of the two off.

For `text/plain`, `application/json`, `text/xml` the engine applies the base sheet only.

## 3. Curtain (designed, the adoption mechanics are verified)

Purpose: no light frame may be painted before the mirrors exist.

Adopted synchronously at `document_start` (verified: adoption works there, `<head>` does not exist
yet, and nothing is added to the DOM):

```css
:root {
  color-scheme: dark !important;
}
html,
body,
body *:not(img, picture, video, canvas, svg, svg *, iframe, embed, object) {
  background-color: #121212 !important;
  color: #e8e8e8 !important;
  border-color: #3a3a3a !important;
}
```

It makes everything uniformly dark and readable. It is on while:

1. the gate has not opened, or
2. a style sheet of the document is in state `pending` (waiting for a cross-origin fetch, or being
   walked in time slices, section 6).

Rules:

- Removed as soon as neither holds. Removing means dropping it from `adoptedStyleSheets`.
- Hard cap: 1500 ms after the gate opened it is removed no matter what.
- It may come back only while the document has had no first contentful paint
  (`performance.getEntriesByType('paint')` has no `first-contentful-paint` entry) and the hard cap
  has not passed. After first contentful paint, or after the cap, it never comes back. Why: before
  anything was painted a curtain cannot be seen as a blink, and a sheet that is found a moment
  after the gate opened is the normal order of a slow page.
- With a warm cache (M6) condition 2 is normally never true.

Before any page sheet has loaded there is nothing to hide: `color-scheme: dark` alone gives a dark
canvas and light default text.

## 4. Gate (verified timings)

One read: `chrome.storage.local.get(['settings', 'verdicts'])`.
Measured in a real extension: 5 ms warm, 37 to 124 ms in the top frame of a cold navigation, about
7 ms in subframes, independent of value size up to 200 KB. A message to the service worker took 5
to 131 ms. So nothing is decided synchronously, and the service worker is not needed to start.

Decision after the read (pure function in `core/settings`, unit tested):

1. Top origin: for the top frame `location.hostname`; for a subframe the last entry of
   `location.ancestorOrigins`.
2. `settings.enabled` false, or `onlyWhenSystemDark` and the OS is light: mode `off`.
3. Site rule for the top host (ARCHITECTURE.md, section 5): its mode, default `smart`.
   In list mode `on-list` a host without a rule is `off`.
4. Subframe and top mode is `invert`: this frame runs invert mode itself. The parent's sheet
   re-inverts the `<iframe>` element, so the two filters do not stack (section 11).
5. Mode `smart` and the site rule says `leaveNative`, or the stored verdict of the top host (key
   `verdicts`) is `dark` and `forceSmart` is not set: start in **native** state (section 10).

`chrome.storage.onChanged` re-runs the decision in every open frame, so the popup toggle works
without reload: `off` detaches all our sheets and observers, `smart` starts the engine, a parameter
change re-renders the templates (no walk).

`pageshow` with `event.persisted` (back/forward cache) re-reads settings.

**Switching a site on in an open tab (designed).** A tab that was loaded while its site was off
has no script in it: the scripts were not registered for that host (ARCHITECTURE.md, section 4),
and a changed registration only affects later navigations. So the worker, after it has updated
the registration, injects both scripts into the open tabs of that host with
`chrome.scripting.executeScript`: the hook with `world: 'MAIN'`, the engine in the isolated world,
both with `allFrames: true` and `injectImmediately: true`. The tabs are found with
`chrome.tabs.query({ url: patterns })`, which the host permissions allow.

The engine then starts late: no curtain (the page is already painted), a full sweep and
reconcile, everything else the same. Both scripts are idempotent. A second injection into the
same document only re-runs the gate: the engine keeps its instance on `globalThis` of the isolated
world, and the hook marks the prototypes it wrapped with a `Symbol.for('okdark.hook')` property
and returns when the mark is there. Switching a site off needs none of this: the running engine
sees `storage.onChanged` and detaches.

## 5. Roots and reconcile

A **root** is the document or a shadow root. Per root the engine owns an ordered list of sheets and
keeps `root.adoptedStyleSheets` equal to:

```
[ ...the page's own adopted sheets, in their order,
  base            (document only)
  attributes      (R42, only if not empty)
  mirror of each sheet in root.styleSheets, in order
  mirror of each page adopted sheet, in order
  inline          (R41, only if not empty) ]
```

Every sheet we adopt (curtain, base, attributes, mirrors, inline, and the sheet of invert mode) is
created with `new CSSStyleSheet({ media: 'screen' })`, so print keeps the page's own colours
(REWRITE-RULES.md, section 9).

`reconcile(root)` computes that list and assigns it only if it differs from the current array
(every assignment invalidates style). It is the single entry point for all triggers:

| Trigger                                                                                                    | How it is seen                                                                                                                                                                                                                                                                | Status                                                                           |
| ---------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `<style>` or `<link rel=stylesheet>` added, removed, text changed, `media`/`disabled`/`href`/`rel` changed | `MutationObserver` on the root (`childList`, `subtree`, `attributes` with a filter that holds `media`, `disabled`, `href`, `rel` and the names of section 7), plus `childList` and `characterData` on each `<style>`. `rel="preload"` switched to `stylesheet` is fixture F58 | standard                                                                         |
| `<link>` finished loading                                                                                  | `load` and `error` listeners on the root, capture phase                                                                                                                                                                                                                       | **verified**: fired before first paint in 3 of 3 runs                            |
| a frame is about to paint while a `<link>` is still loading                                                | `requestAnimationFrame` loop that runs **only while** at least one link is loading, and compares `root.styleSheets` with the known set                                                                                                                                        | designed                                                                         |
| CSSOM edits, `sheet.disabled` set by script, `adoptedStyleSheets` assigned                                 | hook events (section 9)                                                                                                                                                                                                                                                       | **verified**: synchronous. The `disabled` setter and `okdark:group` are designed |
| shadow root created                                                                                        | hook event on the host, declarative roots by sweep                                                                                                                                                                                                                            | verified / designed                                                              |

`MutationObserver` callbacks and hook events both run before the next paint, so a sheet that is
readable is mirrored before the user can see it unmirrored.

### Shadow roots

- A root is found by: the hook event `okdark:root` (script created roots), a sweep at gate time and
  at `DOMContentLoaded` over all elements (declarative shadow DOM), and by checking every added
  custom element (name contains `-`) in the mutation callback.
- Closed roots are reached with `chrome.dom.openOrClosedShadowRoot(host)` (**verified**, including
  adopting a sheet into the closed root).
- `attachShadow` is often called on a host that is not connected yet. An event on a detached node
  never reaches `document`. The hook therefore keeps such hosts in a list and retries in a
  microtask and then on animation frames for up to 10 s, until the host is connected.
- For each root the engine adds its own `okdark:root` listener **on the root**. A listener outside
  a closed tree cannot see the real target of an event from inside it.
- Sheets are shared: one `CSSStyleSheet` adopted by 70 component instances is walked once
  (`WeakMap<CSSStyleSheet, Entry>`) and its one mirror is adopted by all of them (**verified** on
  USOSweb: 72 roots). `<style>` elements with identical text in many roots are walked once
  (`Map<text, mirror>`). MDN has 142 roots with repeated styles, so this matters. Sharing is sound
  because a walk reads nothing outside its own sheet: the surface lookup of REWRITE-RULES.md R48
  stays inside the sheet for this reason.
- Page code may assign `root.adoptedStyleSheets = [a, b]` and drop ours. The hook reports the
  assignment, the engine reconciles in the same task. `adoptedStyleSheets.push(x)` cannot be
  observed, so every reconcile of any root also checks the arrays of all known roots. A push with no
  other activity is noticed late (limit).

## 6. Sheet states

`WeakMap<CSSStyleSheet, Entry>` with `state`:

| State     | Meaning                               | Mirror                            |
| --------- | ------------------------------------- | --------------------------------- |
| `ok`      | walked                                | yes                               |
| `empty`   | walked, nothing to mirror             | none                              |
| `pending` | waiting for text, or walk in progress | none yet, counts for the curtain  |
| `failed`  | text could not be fetched or parsed   | none, counts as degraded coverage |

Walking a readable sheet: `walk(sheet) -> template`, `render(template, params) -> css`,
`mirror.replaceSync(css)`. Cost in the unoptimised reference: 15 to 60 ms per 1000 style rules.

**Output gate.** Every block and every declaration that a walk writes passes the writers of
REWRITE-RULES.md R55 (**verified** in the reference engine). They need the judge of R52: one
random name from `crypto.getRandomValues` and one scratch `CSSStyleSheet`. Both are made once per
engine, when smart mode starts and before the first walk (**designed**). This is no write to the
page: the scratch sheet is adopted nowhere, nothing in it loads or applies, and page script cannot
see it. The word "gate" alone means the start-up gate of section 4 in this document.

**Time slicing (designed).** A walk that is estimated to exceed 40 ms
(`rule count * measured cost per rule`) is done in slices of at most 40 ms per frame. The sheet is
`pending` meanwhile, so during the first load the curtain covers it. GitHub's 17 568 rules cost
616 to 790 ms in the reference engine: without slicing that is one blocked frame of that length.

**Changes to a known sheet (designed).** Hook events (section 9) are hints. A hint says which
sheet to look at: the sheet of the owner node the event was dispatched on. An event on `document`
is where a sheet without an owner node reports, so it means every known constructed sheet, in
whatever root it is adopted. An event on a shadow host means the constructed sheets of that root.

On a hint the sheet is walked again over its top-level rules. Rule objects are kept in a
`WeakMap<CSSRule, string>` from top-level rule to its template text: a rule object found in that
memo reuses its text, a new one is walked, a missing one drops out. That is right for any insert
or delete at top level, whatever the index, and the re-walk only pays for the new rules. (Assumes
Chrome keeps rule wrapper identity across inserts. M4 must test it and fall back to keying by
`cssText` if not.)

An edit inside a grouping rule (`CSSGroupingRule.insertRule`, `deleteRule`) leaves the top-level
rule object as it was, so the memo would hide it. The hook reports it with its own event,
`okdark:group`: the engine first drops the memo entries of all at-rules of that sheet, then walks
again.

Hints of one task are collected and handled once, in a microtask, which is before the next paint.
There is no change detector that compares a sheet with its last state (DECISIONS.md, D28).

**Line decisions and the memo (designed, not run).** The role of a line colour can depend on
another rule of the same sheet (REWRITE-RULES.md R48). A memo per rule alone would keep a stale
answer when that other rule arrives later, which is the normal order for CSS-in-JS. So:

- while walking, record per sheet every selector text that a line decision looked up in the
  surface index, hit or miss, together with the top-level rule that asked. Record it also while
  the index is still empty. For an edge colour that includes the rule's own selector (R48,
  step 1), so a rule with a single compound is recorded too. Nothing is looked up, and nothing
  recorded, for an edge colour in a block that has a background of its own and for a thin shape
  with a single compound and no pseudo-element;
- when a re-walk meets a new or a removed style rule that declares `background-color`, rebuild the
  index (one pass over the rule list, no value work) and drop the memo entries of the rules that
  were recorded under one of its selectors. They are walked again in the same re-walk;
- the result must equal a full walk of the sheet as it now stands. M4 tests exactly that on F47:
  insert the rule of a bubble after the rule of its arrow, then compare with a fresh walk. The
  same must hold for a background that arrives later for the very same selector.

A `background-color` that a page changes through `rule.style` is not noticed (limit L9).

### Cross-origin sheets (verified pieces)

`sheet.cssRules` throws `SecurityError` for a cross-origin sheet served without CORS (**verified**).
A `<link rel="stylesheet">` whose `href` is cross-origin and that has no `crossorigin` attribute is
such a sheet. The engine does not wait for it to load (designed):

1. As soon as the element is seen (mutation record or sweep), send `css.fetch` with its absolute
   URL to the service worker (**verified**: the worker can read the text). The fetch runs in
   parallel with the browser's own load. The link is `pending` from that moment. Until its sheet
   object exists, the entry is keyed by the link element.
2. Find the `@import` rules at the top of the text and fetch them the same way (depth limit 5).
   A constructed sheet ignores `@import`, so they are found by pattern. The pattern runs on the
   blanked copy of the text, never on the raw text (REWRITE-RULES.md R50, kind 5): comments,
   the inside of strings, bare `url()` bodies and escapes are blanked with every offset kept, and
   the URL is then cut from the original text at those offsets and read as one whole string or
   `url()` token (R54). On raw text the pattern would find an `@import` inside a comment or a
   string.
3. Parse the text in a scratch `new CSSStyleSheet()` with `replaceSync`, walk it with the sheet URL
   as base for `url()` (R11) and with the text as source for R25.
4. If the text arrived first, the template waits and the mirror is attached in the `load` handler
   of the link. If `load` came first, the sheet stays `pending` until the text arrives. Then state
   `ok`, reconcile. On failure state `failed`.

A link whose media does not match the screen (the `media="print" onload` trick) is fetched too, but
it does not count as pending until its media matches. A link with a `crossorigin` attribute is
readable once it has loaded and is walked like a same-origin sheet. Any other sheet whose `cssRules`
throws (a same-origin URL that redirects to another origin) takes the same steps from the moment the
throw is seen.

The worker's checks (ARCHITECTURE.md, section 8) apply to every `css.fetch`: the one at discovery,
the one for an `@import` and the one after a throw. A text that fails them is not returned, and the
sheet is `failed`.

Why at discovery: an earlier draft started the fetch at `load`. A slow cross-origin sheet that had
not loaded when the gate opened then met no curtain (condition 2 of section 3 was false) and
showed its original colours for the length of our fetch (DECISIONS.md, D26).

**Unreadable `@import` inside a readable sheet (designed).** A readable sheet can import a sheet
that is not readable (`@import url(https://other.example/x.css)`): `cssRules` of the imported
sheet throws. Its text is fetched the same way with the absolute URL of the import, parsed in a
scratch sheet and walked in place, inside the conditions of the import (R38). The parent sheet is
`pending` until then. If the fetch fails, the parent is mirrored without the import and the
document is degraded (`failed` + 1).

### Late fix-up for lost shorthands (designed)

If a same-origin `<link>` sheet reports pending longhands that no shorthand explains (R25, counter
`lost`), fetch its text from the engine with
`fetch(href, { credentials: 'same-origin', cache: 'force-cache' })`, build the source index, walk
again and replace the mirror. Only sheets with `lost > 0` are fetched. Seen in the wild: Wikipedia
19 rules, GitHub 111 rules.

## 7. Inline styles (R41) and attributes (R42)

- One `inline` sheet and one `attributes` sheet per root, filled with `insertRule`.
- The attribute text inside the selector (`[style="..."]`, `[bgcolor="..."]`) is written with
  `cssString()` (REWRITE-RULES.md R51), never pasted. A form feed or a carriage return in the text
  would otherwise end the string, and the rest of the attribute would become rules of ours (checks
  T46 to T46c). A text with U+0000 or half a surrogate pair gets no rule: no selector can match
  it.
- Every rule goes through the output gate before `insertRule`: the rule through `wrap`, its
  declarations through `whole` (REWRITE-RULES.md R55). That holds for the first scan and for every
  later mutation record. An inline value that ends open is left out, and the next inline rule is
  still written (checks T54 and T56).
- `Map<attribute text, true>` remembers which texts already have a rule. New texts come from the
  initial scan and from mutation records (`attributeFilter` includes `style`, `bgcolor`, `text`,
  `link`, `vlink`, `alink`, `color`, `fill`, `stroke`, `stop-color`).
- A `style` text is considered only if it matches
  `/color|background|border|outline|fill|stroke|shadow|--/i` and is at most 2000 characters.
  Most script driven inline styles (`transform`, `left`, `opacity`) are skipped by that test at no
  cost.
- No reference counting. When a sheet passes 2000 rules it is rebuilt from the live DOM in an idle
  callback.
- `body[link]`, `body[vlink]`, `body[alink]` map to `:where(body[link="..."] a:link)` and so on.
- Known limits: inline `!important` (L3). An element whose inline colour changes every frame gets a
  new rule per distinct text until the rebuild (acceptable, rare).

## 8. Coverage and status

Per document the engine keeps counts: sheets `ok`, `empty`, `pending`, `failed`, rules with `lost`
longhands, `@scope` blocks without a prelude (`unscoped`, REWRITE-RULES.md limit L2), declarations
and blocks that the output gate refused because their text is not closed (`unclosed`,
REWRITE-RULES.md R55), questions that the output gate put to the parser (`asked`, R52), the
summed length of the mirror texts that are adopted in the document (`mirrorChars`), roots, mode,
verdict, and whether Chrome's flag is on. The top frame sends them to the service worker as
`status` whenever they change (debounced 250 ms). The popup shows them, the badge shows a mark
when a document is degraded: `failed > 0`, `lost > 0` after the late fix-up, `unscoped > 0` or
`unclosed > 0`. `asked` degrades nothing: a text that the parser judged closed is written like any
other. It is kept for the test report (TESTING.md section 5).

`mirrorChars` (**designed**) degrades nothing either. It counts the mirrors only, each mirror once
and with its current text. The other sheets we adopt (curtain, base, attributes, inline, invert)
are not mirrors of a page sheet and are not counted. The harness divides it by the length of the
page's own CSS text to get the mirror size of a page (TESTING.md section 8).

## 9. Hook script (MAIN world)

Size limit 2 KB. No state except the retry list. It installs once per document: it marks the
prototypes it wrapped with a `Symbol.for('okdark.hook')` property and returns when the mark is
there (section 4, switching a site on). It wraps, each with `new Proxy(original, { apply })`.
`Function.prototype.toString` of such a Proxy gives `function () { [native code] }`: it looks
native, but the method name is gone. That is accepted (PITFALLS.md P32).

| Wrapped                                                                                    | After the original runs, dispatch                                                     |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------- |
| `CSSStyleSheet.prototype.insertRule`, `deleteRule`, `replaceSync`, `addRule`, `removeRule` | `okdark:sheet` on `sheet.ownerNode` if it has one, else on `document`                 |
| `CSSStyleSheet.prototype.replace`                                                          | the same, when its promise resolves                                                   |
| `CSSGroupingRule.prototype.insertRule`, `deleteRule`                                       | `okdark:group` on the owner node of `rule.parentStyleSheet`, else on `document`       |
| setter of `disabled` on `StyleSheet.prototype`                                             | `okdark:sheet` on the owner node of the sheet, else on `document`                     |
| setter of `adoptedStyleSheets` on `Document.prototype` and `ShadowRoot.prototype`          | `okdark:sheet` on the document, or on the shadow host                                 |
| `Element.prototype.attachShadow`                                                           | `okdark:root` on the host (`bubbles`, `composed`), retried while the host is detached |

Events are plain `Event` objects without data. The engine treats them as hints and looks at the
real state itself (section 6, "Changes to a known sheet"). `okdark:sheet` and `okdark:group` on an
owner node bubble and are composed, like `okdark:root`, so a listener on the root sees them.

The hook holds no part of the output gate: no judge, no scratch sheet, no random name. Those live
in the isolated world only (ARCHITECTURE.md section 8).

Why the `disabled` setter: a page that switches themes with `sheet.disabled = true` changes no
attribute, so no mutation record tells us. A disabled sheet has no mirror.

Verified in the spike: a MAIN world script registered by the extension runs under a page CSP of
`script-src 'self'`, its events reach the isolated world synchronously (2 events for 2 `insertRule`
calls, 1 for `attachShadow`).

Not hooked on purpose: `CSSStyleDeclaration` methods. They are on the hot path of every animation
library. A page that edits a rule through `rule.style.setProperty(...)` is not noticed until
something else triggers a walk of that sheet (limit L9). The `MediaList` object of a sheet
(`sheet.media.mediaText = ...`, `appendMedium`) is not hooked either, with the same limit.

## 10. Native dark detection (M7, designed)

Goal: a site that is already dark is left alone.

Because dark colours map to themselves, a dark site already looks almost unchanged in smart mode.
Detection removes the remaining differences (borders, small lightness shifts) and the cost.

**Measure.** After `DOMContentLoaded`, in one task so that nothing is painted in between:

0. adopt a scratch sheet `*, *::before, *::after { transition: none !important }`;
1. set `disabled = true` on all our sheets of the document (skip this step in native state);
2. read the page background: `background-color` of `body`, if transparent of `html`, if
   transparent the canvas (dark only if the page's own `color-scheme` is dark);
3. read `color` of `body`;
4. sample a 5 by 5 grid of viewport points with `document.elementsFromPoint`, for each take the
   first element with a non transparent `background-color`;
5. set `disabled = false` again;
6. read one computed value again, then drop the scratch sheet.

Why steps 0 and 6: without them `getComputedStyle` returns the start value of a transition, and that
is our own dark colour, on every page that has `transition: background-color` on `body` or on a
panel. The verdict would be a false `dark` (PITFALLS.md P31). Measured on rossmann.pl: its consent
box (`transition: background-color 0.9s`) was `rgb(79, 79, 79)` 400 ms after the engine was applied
and `rgb(18, 18, 18)` after 3.4 s. The read in step 6 applies the re-enabled sheets while
transitions are still off, so the page does not animate back. Side effect, accepted: transitions of
the page that are running at that moment end early. A re-measure in native state (steps 2 to 4 only)
switches no sheet and needs neither step.

**Verdict.** `dark` if the page background lightness (OKLCH L) is below 0.35, the body text
lightness is above 0.6, and at least 70% of the grid samples are below 0.4. `light` if the page
background is above 0.6. Otherwise `mixed`, which is treated as light.

**Act.**

- Verdict `dark` in smart mode: switch to **native state**: remove mirrors, inline and attribute
  sheets, keep one rule `:where(:root) { color-scheme: dark }` (zero specificity, so any
  declaration of the page wins; it only darkens scrollbars and unstyled controls of a dark page
  that declared nothing). Store the verdict (below).
- Next visit starts in native state: no walk. The curtain is adopted at document start as always,
  because the verdict is only known when the gate's read returns (5 to 124 ms). It is dark like
  the page, and it is dropped when the gate opens. After `DOMContentLoaded` the measure runs again
  (steps 2 to 4 only). If the verdict is no longer `dark`, switch to smart mode at once and update
  the stored verdict.
- Re-measure when: an attribute of `html` or `body` changes (theme toggles set a class or
  `data-theme`), debounced 100 ms, and when `prefers-color-scheme` changes.
- The user can overrule per site: `leaveNative` or `forceSmart`.

**Storing the verdict.** Not in the cache record and not in `settings`. The engine of the top
frame sends `verdict.put { v }` to the worker. The worker writes
`verdicts[<hostname of sender.origin>]` in `chrome.storage.local` under the key `verdicts`:
`Record<string, { v: 'dark' | 'light'; at: number }>`, at most 500 hosts, the oldest `at` dropped
first. The gate reads it together with the settings (section 4), so detection does not depend on
the cache of M6. The engine sends a verdict only when it differs from what the gate read: a first
`light` is not stored, a missing entry means light.

## 11. Invert mode (designed)

The fallback for a site where smart mode fails. One sheet:

```css
:root {
  color-scheme: light !important;
}
html {
  filter: invert(1) hue-rotate(180deg) !important;
  background-color: #fff !important;
}
img,
video,
canvas,
iframe,
embed,
object,
svg image,
[style*='background-image'] {
  filter: invert(1) hue-rotate(180deg) !important;
}
```

The filter is on `html` only: on the root element it does not turn `position: fixed` descendants
into scrolling ones. `picture` is not in the list: an `img` inside it would be inverted twice.
Every frame runs the same sheet (section 4, step 4), and the sheet of the parent re-inverts the
`<iframe>` element, so a frame is not inverted twice. The user picks it per site in the popup. It
is never switched on automatically in v1. It is built in M5, because the popup offers it.

## 12. Cache (M6, designed)

Where and who: ARCHITECTURE.md, section 6. Record of one origin:

```ts
type CacheRecord = {
  v: 1;
  build: string; // extension version, a different build invalidates the record
  browser: number; // major version of the browser whose parser judged the templates
  at: number; // last use: the newest `at` of its sheets
  sheets: Record<
    string,
    {
      // key: absolute URL, or 's:' + hash of the text for <style>
      fp: string; // fingerprint, see below
      tpl: string; // template text (REWRITE-RULES.md, section 13)
      lost: number;
      checked: number; // time of the last full revalidation
      at: number; // last use of this entry, set by the worker
    }
  >;
};
```

- **Request.** At document start the engine sends `cache.get` in parallel with the settings read.
  If the answer is not there when a sheet is ready, the sheet is walked normally. The answer is
  the whole record of the origin, also the templates that this page does not use. What that
  costs for a large record is not known. M6 measures it and splits the answer if it takes more
  than 10 ms (`docs/milestones/M6-performance.md`, task 4).
- **Fingerprint** of a readable sheet: rule count, plus a hash of the `cssText` of the first, the
  middle and the last rule, plus `decodedBodySize` from the resource timing entry when available.
  Reading three rules is cheap. A match means: render the template, adopt, no walk.
- **Blocked sheets**: keyed by URL. The cached template is applied immediately (no curtain), the
  text is fetched as usual, hashed, and the mirror replaced only if the hash differs.
- **Revalidation.** A sampled fingerprint can miss an edit in the middle of a file. So once per
  24 h per sheet, in `requestIdleCallback` slices, the sheet is walked fully and compared with the
  template. A difference replaces the mirror and the record.
- **Not cached**: constructed sheets, `<style>` texts shorter than 2 KB, sheets that contain one
  of the template control characters (REWRITE-RULES.md, section 13).
- **Judged by one parser.** A template holds only text that the output gate let through, and for
  some of it the browser's own parser was the judge (REWRITE-RULES.md R52). Another browser
  version may read a text differently. So a record is bound to the browser's major version the
  way it is bound to the build: a record with another `browser` value is ignored and built again.
  A parameter change needs no new check, because parameters change only numbers inside our own
  text (REWRITE-RULES.md, section 13).
- **Write and last use.** After load, in an idle callback, the engine sends one `cache.put`. It
  carries the new or changed entries (`sheets`) and the keys of the entries that matched on this
  page (`used`), by fingerprint or, for a blocked sheet, by URL. The worker merges the entries
  into the record of `sender.origin` and sets the `at` of every entry that is new, changed or
  used, with its own clock. The `at` of the record is the newest `at` of its entries. When
  nothing is new and nothing changed, the message carries only keys. There is no extra message
  for the last use. Like everything in `cache.put`, the keys can touch only the record of the
  sender's origin.
- **Limits.** Sizes are template text: the summed length of the `tpl` texts.
  - One origin holds at most 16 MB. The largest page measured has 5217 KB of mirror text
    (github.com, `research/README.md`, "Mirror size and parse cost"), the pages of one site share
    most of their sheets, and 3 times the largest page leaves room for the sheets that only some
    page types use. Over the limit the entries of that origin with the oldest `at` are dropped
    first, until the record fits. An entry that alone is over the limit is not stored.
  - The whole store holds at most 256 MB. Over it whole origins are dropped, the one with the
    oldest record `at` first.
  - The worker keeps the size of each record next to the record, so it does not read templates
    to count.
  - Dropping costs only time: a sheet without an entry is walked again.
  - A template is the mirror text with slots in place of the colours, so it is expected to be
    about the size of the mirror. That is an expectation, not a measurement. M6 measures the
    template text of the bench pages before it builds the store, and corrects the 2 limits by a
    plan correction if they are off (`docs/milestones/M6-performance.md`, task 4).
  - The first numbers of this plan were 5 MB per origin and 500 origins, with one `at` per
    origin. They dated from the time when the plan took the mirror of a page to be about a third
    of its CSS, which was true for the first prototype only. One page could fill its origin,
    nothing said what to drop inside an origin, and 500 origins of 5 MB allowed 2.5 GB, which
    nobody chose (STATUS.md, "Plan corrections").

## 13. Frames

- The two scripts run in every frame, including `about:blank`, `srcdoc` and `blob:` frames
  (`matchOriginAsFallback`).
- Every frame decides by the **top** origin's site rule, so a page and its embeds switch together.
- A frame created and scripted synchronously by its parent may get the hook too late (Chrome
  injects into such frames after the parent's script continued). The engine still reconciles on
  its first run, so the result is correct, only the first paint of that frame may flash.

## 14. What can still flash, and why it is accepted

| Case                                                                       | Result                                                                                                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| first visit, cross-origin sheet without CORS                               | curtain (uniform dark) for the duration of one fetch                                                              |
| cross-origin sheet without CORS that is found after first contentful paint | original colours for the time our fetch lags behind the browser's own load of the same URL (they run in parallel) |
| first visit, more than about 3000 rules                                    | curtain for the sliced walk                                                                                       |
| huge sheet that arrives after the curtain is gone                          | original colours until its sliced walk ends                                                                       |
| `adoptedStyleSheets.push()` with no other activity                         | that component stays light until the next trigger                                                                 |
| subframe scripted synchronously by its parent                              | one light frame inside that subframe                                                                              |
