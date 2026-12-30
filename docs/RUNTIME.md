# Runtime

What the engine does in a page, in time order. What has no mark is built (`src/engine`, `src/hook`)
and runs in the fixtures. **verified** marks a fact about the browser that was proven, in the spike
(`research/README.md`) or by the test that is named. **designed** marks what is not built yet.

## 1. Timeline of one frame

```
document_start
  hook script installs its wrappers (MAIN world)                         section 9
  engine starts (ISOLATED world)
    bail-outs                                                            section 2
    curtain sheet adopted, synchronously                                 section 3
    listeners on the document start, they only queue                     section 5
    gate: read settings and verdicts (async)                             section 4
gate opens
    mode off      -> remove curtain, stop everything
    mode invert   -> invert sheet, remove curtain                        section 11
    mode smart    -> output gate made, base sheet, observer started,
                     cache asked, every root reconciled                  sections 5 to 8, 12
    known as dark -> one small sheet, remove curtain, no walk, and the
                     dark check as soon as there is something to judge   section 10
    the answer of the cache can arrive now or later                      section 12
sheets load, DOM grows, page scripts add styles
    every change -> reconcile, before the next paint
curtain removed when no sheet of the document is pending                 section 3
    one look at the buttons before the next paint                        section 16
after DOMContentLoaded
    one look for shadow roots that nobody reported, while idle           section 5
    native dark check, before the next paint                             section 10
    pictures, while idle                                                 section 15
1 s after the page has loaded, in the background
    new templates go to the store, kept ones are compared                section 12
```

Nothing runs on an idle page: no interval and no frame loop (principle P5). Work happens only in
response to an event. Work with pictures waits for an idle moment. Some work is delayed once: the
status report by 250 ms, a look at the theme by 100 to 300 ms, the check of a style sheet of another
site by 200 ms (section 6), the end of the curtain by 1500 ms, the next search for backgrounds and
the next look at all buttons by a multiple of what the last one took (sections 15 and 16), what goes
to the store by 1 to 5 s (section 12), and the end of the sheet that keeps new colours of buttons
from fading in by 1 to 4 s (section 16). Frames are watched only while a page loads: when a sheet is
awaited, for at most 10 s (section 5), and on a site that is known as dark until the page can be
judged (section 10).

## 2. Bail-outs

Checked synchronously, first thing. If any holds, the engine changes nothing in this frame:

- `document.contentType` is an image, a film, a sound or a PDF file
  (`/^(?:image|video|audio)\/|\/pdf$/`). Chrome's own viewers are left alone, and so is an SVG file
  opened in a tab (it is a picture). Every other document runs like a page: plain text and JSON
  (fixture F70), and by the same test XML, and a script or a style sheet in a tab, which Chrome
  shows as text on white.
- `matchMedia('(forced-colors: active)').matches` (the user has an OS high contrast theme).
- Chrome's own "Auto Dark Mode for Web Contents" flag is on. It darkens pages by itself. Whether a
  page can opt out depends on the Chrome version (**verified**, `research/spike/chrome-flag.mjs`).
  Chrome 156: nothing opts out. Chrome for Testing 161: an element with `color-scheme: only light`
  is left alone, `<meta name="color-scheme" content="only light">` frees the elements that have no
  `color-scheme` of their own, and `:root{color-scheme:only light}` in a style sheet does not free
  the elements inside. No opt-out works in both, so the engine does not try one: it detects the flag
  and stands down. Detection: with the flag on, an element styled
  `background-color: canvas; color-scheme: light` computes to `rgb(18, 18, 18)` instead of
  `rgb(255, 255, 255)` (**verified** on a probe element, in both versions). The engine may not add a
  probe element, so it does the same on the root: adopt a scratch sheet for
  `:root:not(#okdark#okdark#okdark)` with
  `background-color:canvas!important;color-scheme:light!important;transition:none!important`, read
  `getComputedStyle(document.documentElement).backgroundColor`, drop the sheet, all in one task
  (`hasChromeFlag()` in `src/engine/start.ts`). At `document_start` the DOM is still empty then. An
  engine that starts late finds a page with rules for `html` of its own: the 3 ids outweigh them, no
  page has this id on its root (PITFALLS.md P150), and the start value of a transition is not taken
  for the flag (test "what a page does with its root is not taken for a browser that darkens pages"
  in `tests/e2e/edits.spec.ts`). Only the top frame asks: in a frame inside, a question about style
  has the whole page around it laid out first (PITFALLS.md P98). It writes the answer to
  `chrome.storage.local` (`chromeFlag`) when it is another one than before, and the frames inside
  take the stored one from the read of section 4. So on the first page after the user has switched
  the flag, frames inside can still go by the old answer. The status says so (`chromeFlag`): the
  icon gets its mark (section 8), and the popup tells the user to turn one of the two off
  (`tests/e2e/chrome-dark.spec.ts`, a browser with this flag).

## 3. Curtain

Purpose: no light frame may be painted before the mirrors exist. Code: `src/engine/curtain.ts`.

Adopted synchronously at `document_start` (**verified**: adoption works there, `<head>` does not
exist yet, and nothing is added to the DOM), when the document is still loading:

```css
:root {
  color-scheme: dark !important;
}
/* X, X::before, X::after with
   X = :is(html, body, body *:not(img, picture, video, canvas, svg, svg *, iframe, embed, object))
       :not(#okdark#okdark#okdark) */
X {
  background-color: #121212 !important;
  background-size: 0 0 !important;
  color: #e8e8e8 !important;
  border-color: #3a3a3a !important;
}
```

It makes everything uniformly dark and readable.

- `:not(#okdark#okdark#okdark)` is true for every element and gives the rule the specificity of 3
  ids. So it beats the `!important` of nearly every page rule. What still wins: an `!important` rule
  with more ids, one in a cascade layer, and an inline one.
- No layer, although `!important` in a layer would beat every rule outside of layers (PITFALLS.md
  P57). The curtain had one until 29.12.2026. It goes as soon as the page is ready, and when a sheet
  with a layer goes Chrome lays out all text of the page again (PITFALLS.md P97, DECISIONS.md D54).
- A background image is hidden by its size. The browser still loads it, so nothing is late when the
  curtain goes (**verified**). `background-image: none` would stop the load.

It is on while:

1. the gate has not opened, or
2. something of the document is awaited: a style sheet in state `pending` (waiting for a text, or
   being walked in time slices, section 6), the text of a cross-origin `<link>` whose media matches,
   or the text of a sheet that has lost shorthands ("Late fix-up").

Rules:

- Removed as soon as neither holds. Removing means dropping it from `adoptedStyleSheets`.
- Hard cap: 1500 ms after the gate opened it is removed no matter what. It goes with a flush, so the
  end of that time makes one at once. If the curtain is still there after it, the flush has failed
  and no mirror of this page can be made: the engine gives up (section 8), which takes it away. The
  timer gets 1 ms more than that, because it can come before the clock says so (PITFALLS.md P142).
- In a page that is mirrored it may come back only while the document has had no first contentful
  paint (`performance.getEntriesByName('first-contentful-paint')` is empty) and the hard cap has not
  passed. After first contentful paint, or after the cap, it never comes back. Why: before anything
  was painted a curtain cannot be seen as a blink, and a sheet that is found a moment after the gate
  opened is the normal order of a slow page.
- A page that was shown in its own colours and gets ours now is covered again, painted or not
  (`coverAgain()`): a page that was dark by itself has turned light (section 10), its site was
  switched to smart from off or from invert, or the engine has come into a page that is open already
  (section 4). It is down only while something of condition 2 is awaited, and for at most 1500 ms.
  Without it a page was white for 266 ms when it turned light with a style sheet of another origin
  that takes 250 ms (`tests/e2e/native.spec.ts`, "a page that turns light is covered until the text
  of its style sheet is there").
- It covers the document only. A shadow root inherits the dark scheme and the text colour and shows
  its own backgrounds until its mirrors are there, which is before the next paint for every readable
  sheet.
- On a later visit a sheet that is kept needs no walk and no text (section 12). Condition 2 is then
  true only until its template is there. A sheet whose rules the page may not read waits for the
  answer of the cache, and so does the curtain for a link to one. When its mirror was kept, the
  curtain waits for nothing more, not even for the browser to load the file: the mirror comes with
  the sheet, before the next paint (`fetchForeign()` in `src/engine/engine.ts`, DECISIONS.md D72).

Before any page sheet has loaded there is nothing to hide: `color-scheme: dark` alone gives a dark
canvas and light default text.

## 4. Gate (verified timings)

One read: `chrome.storage.local.get(['settings', 'verdicts', 'chromeFlag'])`.
Measured in a real extension: 5 ms warm, 37 to 124 ms in the top frame of a cold navigation, about
7 ms in subframes, independent of value size up to 200 KB. A message to the service worker took 5
to 131 ms. So nothing is decided synchronously, and the service worker is not needed to start.

Decision after the read (`decide()` in `src/core/settings/decide.ts`, pure, unit tested). If the
read fails, there is nothing to go on with: the engine takes the curtain away, gives up and says so
(section 8, `tests/e2e/odd-pages.spec.ts`, "an engine that cannot even start says so"):

1. Top origin: for the top frame `location.hostname`; for a subframe the last entry of
   `location.ancestorOrigins`.
2. `settings.enabled` false, or `onlyWhenSystemDark` and the OS is light: mode `off`.
3. Site rule for the top host (ARCHITECTURE.md, section 5): its mode, default `smart`.
   In list mode `on-list` a host without a rule is `off`.
4. Subframe and top mode is `invert`: this frame runs invert mode itself. The parent's sheet
   re-inverts the `<iframe>` element, so the two filters do not stack (section 11).
5. Mode `smart` and the site rule says `leaveNative`, or detection is on, the stored verdict of the
   top host (key `verdicts`) is `dark` and `forceSmart` is not set: start in **native** state
   (section 10). A stored verdict speaks for the page of the top frame: a frame inside looks for
   itself.

`chrome.storage.onChanged` re-runs the decision in every open frame, so the popup toggle works
without reload: `off` detaches all our sheets and observers, `smart` starts the engine, a parameter
change re-renders the templates (no walk). So does a change of the OS colour scheme. The decision
also says whether pictures are looked at (`images`, from `settings.processImages`). That switch
works on an open page as well (section 15).

`pageshow` with `event.persisted` (back/forward cache) and `prerenderingchange` (a page that was
loaded ahead is shown now) read the settings again and report the status again: the icon of the tab
had belonged to another page (`tests/e2e/returning.spec.ts`).

**Switching a site on in an open tab.** A tab that was loaded while its site was off has no script
in it: the scripts were not registered for that host (ARCHITECTURE.md, section 4), and a changed
registration only affects later navigations. So the worker, after it has updated the registration,
injects both scripts into the open tabs that a settings change has switched on, with
`chrome.scripting.executeScript`: the hook with `world: 'MAIN'`, the engine in the isolated world,
both with `allFrames: true` and `injectImmediately: true` (`src/background/inject.ts`). It asks for
all tabs that are not discarded and picks them by the host of their URL. After an install and an
update it does the same for every open tab whose site is on.

The engine then starts late: a full sweep and reconcile, everything else the same. The page is
painted already, so its own transitions would run from its colours to ours: F25 went from light to
dark in 19 steps over 0.35 s. For the first mirrors they are switched off (section 5), and while
the text of a sheet is awaited the page is covered (section 3). Test: "a light page whose colours
change slowly is light, and turns dark in one step" in `tests/e2e/native.spec.ts` (`8a283a1`). Both
scripts are idempotent. A second injection into the same document only re-runs the gate: the engine
keeps its instance on `globalThis` of the isolated world, and the hook marks the prototypes it
wrapped with a `Symbol.for('okdark.hook')` property and skips each one that has the mark. Switching
a site off needs none of this: the running engine sees `storage.onChanged` and detaches.

A reloaded or updated extension leaves an engine in the page that has lost its connection
(`chrome.runtime.id` is gone). The new engine fires `okdark:start` on the document. The old one
hears it, takes its sheets away and stops. Its sheets are known by their media text (section 5).
When no new engine comes, because the extension was removed or its update has not reached the tab,
the old one keeps the page dark. Chrome does not answer its messages any more, it throws
(PITFALLS.md P143), so `send()` in `texts.ts` turns that into an answer that has failed, and the
page hears nothing of it (`tests/e2e/failing.spec.ts`).

## 5. Roots and reconcile

A **root** is the document or a shadow root. Per root the engine owns an ordered list of sheets and
keeps `root.adoptedStyleSheets` equal to (`reconcile()` in `src/engine/engine.ts`):

```
[ ...the page's own adopted sheets, in their order,
  base            (the document, and a shadow root whose mirrors need it, REWRITE-RULES.md section 10)
  attributes      (R42, only if not empty, or if it has a cascade layer)
  mirror of each sheet in root.styleSheets that is in use, in order
  mirror of each page adopted sheet, in order
  inline          (R41, 2 sheets: for parts of a text, then for whole texts. Only if not empty)
  images          (section 15, only if not empty)
  kept            (section 16, only if not empty)
  the new pictures (section 15: one sheet, document only, only if there is one)
  the sheet of invert mode or of a dark site (document only, then without everything above)
  curtain         (document only) ]
```

Every sheet we adopt is created with `new CSSStyleSheet({ media: 'screen, okdark' })`, so print
keeps the page's own colours (REWRITE-RULES.md, section 9). The unknown media type is also how an
engine knows the sheets of an earlier one. Copies of a sheet have one mirror, and it stands once, at
the place of the last copy (section 6).

**In use.** A sheet with `disabled`, or with a print only media list, has no mirror. In a document
that is not enough: `document.styleSheets` also lists alternate sheets that are off, and `disabled`
is `false` for them (**verified**, fixture F24). So `inUse()` applies the rule of titles itself: a
sheet with a title counts only when it has the preferred one, which is the title of the first titled
sheet that is not `alternate`; an `alternate` link without a title is off; a link that script has
switched on (`link.disabled = false`) counts whatever its title is.

`reconcile(root)` computes that list and assigns it only if it differs from the current array
(every assignment invalidates style). A sheet of section 16 that goes by itself is no difference.
Two things let our colours fade in, from the light ones of the page: a rule of the page for `*` that
gives everything a transition (`isMovingAll()`), and a page that was shown in its own colours until
now (section 3, "Rules"). Then a list with a new sheet is adopted together with a sheet that
switches all transitions off, the styles are brought up to date, and that sheet goes again
(`adoptStill()` in `src/engine/style.ts`, PITFALLS.md P100). `reconcile()` is the single entry point
for all triggers:

| Trigger                                                                                                    | How it is seen                                                                                                                                                                                                                                                                                                           | Status                                                |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------- |
| `<style>` or `<link rel=stylesheet>` added, removed, text changed, `media`/`disabled`/`href`/`rel` changed | `MutationObserver` on the root (`childList`, `subtree`, `attributes` with a filter that holds `media`, `disabled`, `href`, `rel` and the names of section 7), plus `characterData` on each `<style>`. A removed sheet is noticed by the number of `styleSheets`. `rel="preload"` switched to `stylesheet` is fixture F58 | standard                                              |
| `<link>` finished loading                                                                                  | `load` and `error` listeners on the root, capture phase                                                                                                                                                                                                                                                                  | **verified**: fired before first paint in 3 of 3 runs |
| a frame is about to paint while a `<link>`, or a sheet that a sheet imports, is still loading              | `requestAnimationFrame` loop that runs **only while** something is loading and at most 10 s after the last new one. It compares the sheet of each owner with the one it had. Needed: a sheet with `@import` is painted when its imports arrive, and its `load` event comes a task later (**verified**)                   | `tests/e2e/loading.spec.ts`                           |
| CSSOM edits, `sheet.disabled` set by script, `adoptedStyleSheets` assigned or pushed to                    | hook events (section 9)                                                                                                                                                                                                                                                                                                  | `tests/browser/hook.spec.ts`                          |
| shadow root created                                                                                        | hook event on the host, declarative roots by sweep                                                                                                                                                                                                                                                                       | fixtures F42 to F45                                   |
| `document.open()`                                                                                          | it removes the listeners of the document: a new child of the document adds them again                                                                                                                                                                                                                                    | fixture F57                                           |

`MutationObserver` callbacks and hook events both run before the next paint, so a sheet that is
readable is mirrored before the user can see it unmirrored.

### Shadow roots

- A root is found by: the hook event `okdark:root` (script created roots), and by looking at every
  custom element (name contains `-`) in the document and in each added subtree. No selector can ask
  for a part of an element's name, so an XPath expression finds them. Declarative roots on plain
  elements are reported by nobody: once after `DOMContentLoaded`, while the browser is idle, the
  engine looks at the elements that can have a root (`div`, `span`, `section` and 15 more).
- Closed roots are reached with `chrome.dom.openOrClosedShadowRoot(host)` (**verified**, including
  adopting a sheet into the closed root).
- Asking for a closed root is slow, so it is done for custom elements and for hosts that the hook
  reports. Only an engine that starts late (section 4) asks for every candidate of that look. So one
  that starts with the page does not find a closed root that the parser makes on a plain element
  (limit L44).
- `attachShadow` is often called on a host that is not connected yet. An event on a detached node
  never reaches `document`. The hook therefore keeps such hosts in a list (as `WeakRef`) and retries
  in a microtask and then on animation frames for up to 10 s, until the host is connected. An open
  root of a custom element is not kept: the engine finds it when the element is added.
- For each root the engine adds its own `okdark:root` listener **on the root**. A listener outside
  a closed tree cannot see the real target of an event from inside it.
- Sheets are shared: one `CSSStyleSheet` adopted by 70 component instances is walked once
  (`WeakMap<CSSStyleSheet, Entry>`) and its one mirror is adopted by all of them (**verified** on
  USOSweb: 72 roots). `<style>` elements with the same text and links to the same file are walked
  once too, in one root or in many (section 6, "Copies of a sheet"). MDN has 142 roots with
  repeated styles, so this matters.
- A page can move a component into a frame. The root is in another document then, and that one may
  not have the sheets of ours (PITFALLS.md P149). As long as it is there no part of the engine sees
  the root (`isAway()`, `allRoots()`). When the component comes back it has lost its sheets, so
  `addRoot()` has it looked at again (`tests/e2e/edits.spec.ts`, "a component that script moves into
  another document, and back again").
- Page code may assign `root.adoptedStyleSheets = [a, b]` and drop ours. The hook reports the
  assignment, the engine reconciles in the same task. `adoptedStyleSheets.push(x)` calls no setter,
  but the page has to read the list first, so the hook wraps the getter as well and the engine looks
  at the root again (**verified**: "a push into adoptedStyleSheets is one event, and the engine
  finds the sheet" in `tests/browser/hook.spec.ts`). A page that keeps an array it read long ago and
  pushes into it later is noticed at the next trigger (limit).

## 6. Sheet states

`WeakMap<CSSStyleSheet, Entry>` with `state`:

| State     | Meaning                                                                                            | Mirror                            |
| --------- | -------------------------------------------------------------------------------------------------- | --------------------------------- |
| `ok`      | walked                                                                                             | yes                               |
| `empty`   | walked, nothing to mirror                                                                          | none                              |
| `pending` | waiting for text, or walk in progress                                                              | none yet, counts for the curtain  |
| `failed`  | text could not be fetched or parsed, or the media list of a `<style>` cannot be written down (R55) | none, counts as degraded coverage |

A sheet can also be `ok` and partial: something that it imports has not arrived. The entry is
dropped and the sheet walked again when it has.

Walking a readable sheet: `startWalk(content) -> template`, `render(template) -> css`, a new mirror
with that text (`src/engine/walker.ts`, `sheets.ts`). What it costs: STATUS.md, "Cost". Two things
make a walk needless: a copy of the sheet that has been walked (below), and a template from an
earlier visit (section 12).

**A mirror that is written again** gets the new text with `replaceSync()`: after the late fix-up
below, after a large edit by script, and when the media list of the sheet or the colours in the
popup change. One with a cascade layer in its text does not: Chrome would lay out all text of the
page again (PITFALLS.md P97). `patch()` in `src/engine/patch.ts` makes it equal to the new sheet
instead. It compares the two rule by rule by their `cssText`, goes into grouping rules with the same
head, and takes out and puts in only what differs. When that does not work, or when the text is
longer than 200 000 characters, `replaceSync()` is used after all.

**Output gate.** Every block and every declaration that a walk writes passes the writers of
REWRITE-RULES.md R55. They need the judge of R52: one random name from `crypto.getRandomValues` and
one scratch `CSSStyleSheet`. Both are made once, when smart mode starts and before the first walk.
This is no write to the page: the scratch sheet is adopted nowhere, nothing in it loads or applies,
and page script cannot see it. The word "gate" alone means the start-up gate of section 4 in this
document.

**Time slicing.** All walks of one flush together may take 40 ms. A walk that is not done by then
goes on in slices of 40 ms with a `scheduler.yield()` between them. The time is looked at after
every 16 rules, no estimate is needed. The sheet is `pending` meanwhile, so during the first load
the curtain covers it. GitHub's 17 568 rules cost 616 to 790 ms in the reference engine: without
slicing that is one blocked frame of that length. (Fixture F54 has 20 000 rules in one sheet. How
long the longest frame is there is not measured yet: that belongs to `pnpm bench`, M6.) While the
answer of the cache is awaited, a `setTimeout()` stands in for the `yield()`, which would go on
before a message that has arrived (PITFALLS.md P104). When the answer brings a template for the
sheet, the walk is dropped.

**Copies of a sheet** (`entryFor()` in `src/engine/sheets.ts`, `tests/e2e/copies.spec.ts`). Sheets
with the same media list, key and print (section 12) have one entry. So they are walked once and
have one mirror. In a root it stands once, at the place of the last copy: what an earlier copy says,
the last one says again later, so only the last one can win. Why it matters: PITFALLS.md P102 and
DECISIONS.md D56.

A walk reads nothing outside of its sheet but one thing: what the document knows about the names of
variables, their levels (REWRITE-RULES.md, section 5). The surface lookup of R48 stays inside the
sheet for this reason. A template notes the level that it was written for with each name, and a copy
may use it only as long as the document knows no more (`isUpToDate()`). When it does:

- the copy is walked, and the others take over its entry as soon as it is ready (`newer`);
- a sheet that copies have waited for is walked a second time, once, if more is known at the end of
  its walk than at the beginning (`isAgain`).

Nothing is shared by a sheet that script has changed, one with `@import`, an empty one, a
constructed one, the `<style>` of an SVG and a `<style>` without a text: script has filled that one
rule by rule, and nothing tells it from the next one. When script changes a copy, that copy gets an
entry of its own and the others keep theirs. When script changes a sheet that has its entry for
itself, the entry stays with it and is no longer found under the old text (`setApart()`).

**Changes to a known sheet** (`src/engine/live.ts`). Hook events (section 9) are hints. A hint says
which sheet to look at: the sheet of the owner node the event was dispatched on. An event on
`document` is where a sheet without an owner node reports, so it means every known constructed
sheet, in whatever root it is adopted. An event on a shadow host means that the list of its root has
changed, so the root is reconciled.

A sheet that script can edit keeps its walk: every sheet that is not a `<link>`, and a `<link>` from
its first edit on. The engine holds the list of its top-level rule objects with the text of each. On
a hint it compares that list with `cssRules`. A rule object it knows keeps its text, a new one is
walked, a missing one drops out. That is right for any insert or delete at top level, whatever the
index, and only new rules cost time. The new rules of one task are walked together. Chrome gives the
same object for the same rule across inserts (**verified**: `tests/browser/live.spec.ts`, 3600
random edits, each compared with a fresh walk).

An edit inside another rule (`insertRule`, `deleteRule` of a `CSSGroupingRule` or a `CSSStyleRule`)
leaves the top-level rule object as it was. The hook reports it with its own event, `okdark:group`:
it does not say which rule it was. So the at-rules of the sheet are looked at, and the style rules
that have rules in them or had some at their last walk (`groupsOf()`), and those are walked again
whose `cssText` is another one than at the last such edit. An `@import` always is, because its text
does not say what is in its sheet.

The mirror is changed in the same way, with `insertRule` and `deleteRule` for the rules whose text
differs. When the sheet has media, all its rules are in one block, the last rule of the mirror: only
`@namespace` rules stand before it. An edit can bring the first blend or filter of a shadow root:
then the root gets the base sheet too (REWRITE-RULES.md, section 10). The mirror is written again,
as described above, when more than 50 rules and more than half of the sheet changed. One with a
cascade layer in its text is changed rule by rule however many there are: Chrome would lay out all
text of the page for a new one (PITFALLS.md P97).

Hints of one task are collected and handled once, in a microtask, which is before the next paint. No
loop looks for changes, and no shortcut (number of rules, first and last rule) decides that nothing
has changed (DECISIONS.md, D28, D40).

**Line decisions.** The role of a line colour can depend on another rule of the same sheet
(REWRITE-RULES.md R48). That other rule may arrive later, which is the normal order for CSS-in-JS.
So:

- while walking, record per sheet every selector text that a line decision looked up in the surface
  index, hit or miss, together with the top-level rule that asked. For an edge colour that includes
  the rule's own selector (R48, step 1). Nothing is looked up, and nothing recorded, for an edge
  colour in a block that has a background of its own and for a thin shape with a single compound and
  no pseudo-element;
- which rules give a selector a background is read when an answer can depend on it, and not before
  (`backgrounds()`): most sheets that script fills have no line that asks. What is not read yet
  never holds a selector that was asked for;
- when a rule with such a selector comes or goes, or may have changed inside a grouping rule, the
  rules that asked for one whose background is now another one are walked again in the same update;
- the result equals a full walk of the sheet as it now stands. The test above and F47 check it: the
  rule of a bubble is inserted after the rule of its arrow.

A `background-color` that a page changes through `rule.style` is not noticed (limit L9).

### Cross-origin sheets

`sheet.cssRules` throws `SecurityError` for a cross-origin sheet served without CORS (**verified**).
A `<link rel="stylesheet">` whose `href` is cross-origin and that has no `crossorigin` attribute is
such a sheet. The worker can read its text (`css.fetch`), and the engine does not wait for the
`load` event to find it (fixtures F49, F56, F58).

**What may be asked for** (`src/engine/origins.ts`, tests `tests/e2e/requests.spec.ts`). The worker
loads past the policy of the page and past every blocker. So the engine asks it only for what the
browser loads for this page anyway, style sheets and pictures (section 15) alike:

- files of the page's own site: the same host or a host below it, "www." ignored;
- files of an origin from which the browser has loaded something for this document. The `load`
  events of pictures, scripts and linked style sheets say so (`heard()` in `src/engine/engine.ts`),
  readable ones (`crossorigin`) too, and an `<img>` that has its picture when it is looked at. An
  event that a script of the page has made does not count.

It never asks for what the policy of the page has stopped: `securitypolicyviolation` events say so,
and for the time before the engine came the reports that the browser keeps (`ReportingObserver` with
`buffered: true`). Nor for what the browser could not load.

1. As soon as a link is seen (mutation record or first scan), its text is wanted, and when its media
   match the curtain waits for it. Unless an earlier visit has kept its mirror: then the text is
   only compared, later (section 12). If it may be asked for, the `css.fetch` starts at once, in
   parallel with the browser's own load. If not, it waits until the browser has loaded this sheet,
   or something else from its origin. Texts are kept per absolute URL, once per document
   (`src/engine/texts.ts`).
2. For a `<link>`, or an `@import` in a readable sheet, the event can be over before the engine came,
   and an `error` of a `<style>` does not say which import it means. Then one request in the tab
   finds it out (`tryLoading()`):
   `fetch(url, { mode: 'no-cors', credentials: 'include', cache: 'force-cache' })`. A blocker sees
   it, and when the page has the file it comes out of the HTTP cache. That is why `credentials` is
   `include`: it has to be the request that the page made. The browser keeps only the latest 100
   reports (PITFALLS.md P93). With 100 of them one can be missing. Then an unknown address is not
   tried and counts as stopped: its sheet is `empty`, and the curtain does not wait for it. When the
   browser has loaded the file after all, its `load` event puts that right, and the sheet gets its
   mirror.
3. The worker follows no redirect (ARCHITECTURE.md, section 8). It answers `redirect`, and the
   engine asks once itself with `credentials: 'omit'`: from inside the page the rules of CORS decide
   what may be read. That is the page's own right and adds none.
4. The text is parsed by the browser, in the `<style>` of a document that is shown nowhere and loads
   nothing (`document.implementation.createHTMLDocument`). A constructed sheet would drop its
   `@import` rules (PITFALLS.md P9). There they are ordinary `CSSImportRule` objects, so nothing
   looks for `@import` in the text. Their URLs are resolved and their texts asked for, at most 5
   deep, but only what may be asked for at that moment, without a try and without waiting: no
   element of the page and no report tells whether the browser has loaded them. The import of a
   third site that nothing else was loaded from stays unread (limit L34).
5. The rules are walked with the sheet URL as base for `url()` (R11) and with the text as source for
   R25. If the text arrived first, it waits for the sheet object of the link. If the sheet came
   first, it stays `pending` until the text arrives. Then state `ok`, reconcile.

A sheet that was stopped or could not be loaded is `empty`, and so is one for which the worker gets
HTTP 404 or 410 or a file that is no style sheet: the browser has no rules of it either. It is not
kept for the next visit as a sheet without rules. Any other failure of the fetch gives state
`failed`.

A link whose media do not match has its text asked for just as early, but the curtain does not wait
for it. Many pages load a sheet with `media="print"` and switch it on in `onload`: its text is there
by then, or on its way. What is for print alone gets no mirror until its media change. A link with a
`crossorigin` attribute is readable once it has loaded and is walked like a same-origin sheet. Any
other sheet whose `cssRules` throws (a same-origin URL that redirects to another origin) takes the
same steps from the moment the throw is seen. A text of the page's own origin is asked for in the
page first, with its own credentials, and only then in the worker. The worker's own checks
(ARCHITECTURE.md, section 8) apply to every `css.fetch`.

Why the curtain waits from the discovery on: an earlier draft began at `load`. A slow cross-origin
sheet that had not loaded when the gate opened then met no curtain (condition 2 of section 3 was
false) and showed its original colours for the length of our fetch (DECISIONS.md, D26 and D49).

**Imports of a readable sheet.** The browser loads them. An import that is still on its way has no
sheet yet, so what is there is mirrored, the entry is marked as partial, and the owner is looked at
in every frame until the import has arrived (section 5). A sheet that imports one that is not
readable (`@import url(https://other.example/x.css)`: its `cssRules` throws) waits for the text of
that one, which is asked for by the same rules and walked in place, inside the conditions of the
import (R38). If the fetch fails, the parent is mirrored without the import and the document is
degraded (`failed` + 1).

### Late fix-up for lost shorthands

Some rules lose a shorthand that only the text of the style sheet still knows (R25, counter `lost`).
For a linked sheet the walk asks for that text at the first such rule and goes on (`sourceOf()` in
`src/engine/sheets.ts`). For a text of the own origin that is
`fetch(href, { credentials: 'same-origin', cache: 'force-cache' })` from the engine. A sheet that
has lost nothing is not fetched. Seen in the wild: Wikipedia 19 rules, GitHub 111 rules. Not done
for a sheet that such a sheet imports: what it lost stays lost (limit L4).

The walk notes each rule that has lost something, and each one that declares a custom property, with
the level of that name (R17). When the text is there a second round walks only these again
(`recover()` and `repeat()` in `src/engine/walker.ts`), at any depth, in `@layer`, `@media` and
`@supports` too:

- the rules that have lost a shorthand;
- the rules with a custom property whose level has gone up since.

All other rules keep their text. The first round never uses a text that comes while it runs: equal
blocks of the source are told apart by their order (R25), so the index has to be asked for all of
them.

- **The text is there when the walk ends:** the mirror is written once. While the text is on its way
  a `setTimeout()` stands between 2 slices, so that it can arrive (PITFALLS.md P104).
- **It comes later:** the mirror is written with what is known, and once more after the second
  round. The curtain waits for it (section 3).
- **Something else has happened meanwhile:** a sheet that script can have edited, or one whose
  mirror is another one by now, is walked as a whole. When the answer of the cache has come with a
  template for the sheet, that one is taken (section 12).

On a recorded film page of YouTube the first visit walks 23 609 rules, and 46 966 when the whole
sheet was walked twice. The text was there in time for its large sheet (19 851 style rules), and too
late for a smaller one (3544), whose mirror is written twice (29.12.2026). How often it is in time
on other pages is not counted. Tests: `tests/browser/recover.spec.ts` (150 random sheets give the
same text as a new walk that knows everything), "only a rule that has lost something is walked
again" in `tests/e2e/copies.spec.ts`.

## 7. Inline styles (R41) and attributes (R42)

**Rules for `style=""`** (`src/engine/inline.ts`, `tests/e2e/inline.spec.ts`, fixture F55). Script
that moves an element writes a new text in every frame, and mostly the colours in it stay the same.
Such a text needs no rule of its own (DECISIONS.md, D58). So a root has 2 lists:

- `whole`: the first text with a set of our declarations gets a rule for exactly this text.
- `parts`: when the same declarations come with a second text, they get one rule for the parts of
  the text that they are from. It serves every text that has them:
  `:where([style^="color: red;"][style*="; background: #eee;"])`, with `^=` for the first part of
  the text, `$=` for the last and `*=` for one in between. There are at most 200 of these, because
  the browser compares every one with each `style=""` of the page. Above that, and for a selector of
  more than 2000 characters, a text gets a rule of its own again.
- The sheet `whole` comes after `parts`, because the rule of a whole text knows better. A text that
  is not the sum of its parts always has one, with all its declarations: a property that comes
  twice, a thin box that counts as a line, a mask, a string with a `;` in it.
- What stays as it is needs no rule: an inline declaration is stronger than our sheets. The texts
  that need none at all are remembered, so none of them is looked at twice. At 5000 of them, or
  above 2 000 000 characters in all, they are forgotten and the list begins again (PITFALLS.md
  P152).

**For both kinds:**

- One `attributes` sheet and up to 2 for `style=""` per root, filled with `insertRule`
  (`src/engine/rule-list.ts`, `attributes.ts`).
- The attribute text inside the selector (`[style="..."]`, `[bgcolor="..."]`) is written with
  `cssString()` (REWRITE-RULES.md R51), never pasted. A form feed or a carriage return in the text
  would otherwise end the string, and the rest of the attribute would become rules of ours (checks
  T46 to T46c). A text with U+0000 or half a surrogate pair gets no rule: no selector can match
  it.
- Every rule goes through the output gate before `insertRule`: the rule through `wrap`, its
  declarations through `whole` (REWRITE-RULES.md R55). That holds for the first scan and for every
  later mutation record. An inline value that ends open is left out, and the next inline rule is
  still written (checks T54 and T56).
- A map from the attribute text to its rule remembers which texts were seen. New texts come from the
  first scan and from mutation records (`attributeFilter` includes `style`, `bgcolor`,
  `bordercolor`, `text`, `link`, `vlink`, `alink`, `color`, `fill`, `stroke`, `stop-color`).
- A `style` text is considered only if it matches
  `/color|background|border|outline|fill|stroke|shadow|mask|blend|invert|brightness|--/i`. Most
  script driven inline styles (`transform`, `left`, `opacity`) are skipped by that test at no cost.
  A text of more than 2000 characters is known by its first and its last 400 characters, so the
  selector of its rule stays short (R41).
- The rules for inline drawings (R43, R44) are in the `attributes` sheet too. The paints of a
  drawing are counted as its elements are met. From the second one on, or at the first white one,
  text, `<style>`, `<mask>` or `<pattern>`, the drawing is looked at as a whole, once per batch of
  mutation records.
- No reference counting. When one of the lists passes 2000 rules all of them are built again from
  the live DOM in an idle callback, at the latest after 2 s. A page that needs so many gets twice
  that number as its next limit (`tests/e2e/whole.spec.ts`, "inline colours that are gone leave no
  rules behind").
- A form hides its own members behind its inputs: with `<input name="style">` in it, `form.style` is
  that input. So every read of a member of an element that may be a form goes through `real()`
  (`src/engine/form.ts`, PITFALLS.md P67 and P113).
- A relative address in a new text is read against the `<base>` that the page has at that moment
  (`tests/e2e/odd-pages.spec.ts`, "an address in an inline style follows a <base> that comes
  later"). A text that was there before the `<base>` keeps its rule, with the old address.
- `body[link]`, `body[vlink]`, `body[alink]` map to `:where(body[link="..."] a:link)` and so on.
- **Colours that script moves, in a page where every rule is dear** (`src/engine/moving.ts`). When
  the document has the same sheet with a cascade layer in it twice, each new rule has the whole page
  styled again (PITFALLS.md P163, `isTwice()`). There an element whose texts have made 2 rules gets
  the colours of the third and of all later ones from an animation of ours:
  `element.animate(frames, { duration: 0, fill: 'forwards' })`. That stands above `style=""` and
  changes no sheet. 20 colours in 20 frames cost 20 passes over the page before, and at most 2 now
  (`tests/e2e/passes.spec.ts`). The declarations go through the output gate like those of a rule.
  - It adds no node and no attribute. But a page can see it in `getAnimations()`. It has ended at
    once, so nobody waits for it.
  - A rule as before gets: a text with `!important` or a picture, one that has a property twice,
    what is in a shadow root, and every other page.
  - It goes when the text has no colour any more, when the element leaves the page or loses its
    `style`, and when the engine stops. With new settings it is written anew.
  - A page that cancels all animations shows its own colour until the next change (limit L52).
- Known limits: inline `!important` (L3). In every other page an element whose inline colour itself
  changes in every frame gets a rule for each text until the lists are built again. A part is found
  as text, so it is found inside of a string too (L41).

## 8. Coverage and status

The state of a document (`Status` in `src/engine/messages.ts`): what the engine does there (`mode`,
`native`), the last `verdict` of section 10, whether Chrome's flag is on (`chromeFlag`), whether
Dark Reader is at work in the page too (`rival`, section 10), whether something could not be
mirrored (`degraded`), whether the engine gave up (`gaveUp`), and the counts:

- sheets `ok`, `empty`, `pending`, `failed` (an import that could not be read counts here too);
- rules with `lost` longhands (R25), after the late fix-up;
- `@scope` blocks without a prelude (`unscoped`, REWRITE-RULES.md limit L2);
- declarations and blocks that the output gate refused because their text is not closed (`unclosed`,
  R55), and the questions that it put to the parser (`asked`, R52);
- `rules` walked, `roots`, `errors` caught;
- `mirrorChars`, the summed length of the mirror texts in the document. Only test builds measure it.

A document is degraded when `failed`, `lost`, `unscoped`, `unclosed` or `errors` is not 0. `asked`
and `mirrorChars` degrade nothing: a text that the parser judged closed is written like any other.
They are kept for the test report (TESTING.md sections 5 and 8). `mirrorChars` counts every mirror
once, with its current text. The other sheets we adopt (curtain, base, attributes, inline, images,
kept, invert) are no mirrors of a page sheet and are not counted.

**The mark on the icon** is a `!`. It means that okdark is asked for on this page and cannot do all
of its work: the mode is not `off`, and one of `degraded`, `chromeFlag`, `rival` and `gaveUp` is
true (`isMarked()` in `src/engine/messages.ts`, used by the engine and by the worker). The top frame
sends its status to the service worker when that becomes true, and again when it no longer is: 250
ms after the change, and never while the page is only prerendered. The worker keeps the last one of
each tab and sets the mark. The popup asks the engine of the top frame itself (`status.get`). Inner
frames report nothing (their coverage is not shown anywhere).

**Errors.** The entry points of the engine run inside `guard()` (`src/engine/guard.ts`): an error of
ours is counted and never reaches the page. At the third error in a document the engine takes
everything back, reports `gaveUp` and stays away until the next load. A read of the settings that
fails ends it at once, because nothing works without them. So does a curtain that is still there
when its time is over (section 3): with fewer than 3 errors in a page where nothing happens any more
it would stay for good. The start of the engine (`run()` in `start.ts`) and its answer to a newer
version of itself are guarded like the rest. Two places have no guard on purpose: the timer that
writes the status, and the answer to the popup. When only the counting fails, the page stays dark.

- The first look at a root (`follow()` in `engine.ts`) and the look at the page (`check()` in
  `start.ts`) are entry points of their own. A root is on the list for `reconcile()` before it is
  looked at, so an error in that look costs what the look would have found and no more: the sheets
  of the root are mirrored all the same. Until 29.12.2026 one such error took everything back in
  silence, and the popup said that the page was switching over.
- Tests in `tests/e2e/odd-pages.spec.ts`, on pages that hide what the engine reads: "what cannot be
  read is counted, and the rest of the page is dark", "an engine that fails 3 times takes everything
  back and stays away", "a storm of events that look like ours breaks nothing". What cannot be read
  there is one thing, the `style` of some elements: its getter throws.
- `tests/e2e/failing.spec.ts` breaks the engine itself: a copy of the extension gets a line in front
  of `engine.js`. From a certain moment on no rule can be read in our world, and 50 new rules come,
  each one a hint of the hook script: after 3 errors the page has its own colours, and a second
  storm adds no error. No mirror can be made from the first moment on: the curtain goes when its
  time is over. The engine cannot even start: the page is as it was. The extension is taken away
  from an open page (section 4): the page stays dark. The text of a sheet of another origin that
  comes after that cannot be fetched any more, and the page gets no error of ours.

## 9. Hook script (MAIN world)

Size limit 2 KB (it has 2046 of 2048 bytes). No state except the retry list. It installs once per
document: it marks the prototypes it wrapped with a `Symbol.for('okdark.hook')` property and skips
each one that has the mark (section 4, switching a site on). It wraps with
`new Proxy(original, { apply })`. `Function.prototype.toString` of such a Proxy gives
`function () { [native code] }`: it looks native, but the method name is gone. That is accepted
(PITFALLS.md P32).

| Wrapped                                                                                                                   | After the original has run, dispatch                                                                         |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `insertRule`, `deleteRule`, `replaceSync`, `addRule`, `removeRule` of `CSSStyleSheet`                                     | `okdark:sheet` on `sheet.ownerNode` if it has one, else on `document`                                        |
| `replace` of `CSSStyleSheet`                                                                                              | the same, when its promise resolves. Only the promise of a constructed sheet is waited for (PITFALLS.md P94) |
| `insertRule`, `deleteRule` of `CSSGroupingRule` and of `CSSStyleRule` (Chrome gives style rules two methods of their own) | `okdark:group` on the owner node of `rule.parentStyleSheet`, else on `document`                              |
| setter of `disabled` on `StyleSheet` and on `HTMLStyleElement`                                                            | `okdark:sheet` on the owner node of the sheet, else on `document`                                            |
| getter and setter of `adoptedStyleSheets` on `Document`                                                                   | `okdark:sheet` on the document                                                                               |
| getter and setter of `adoptedStyleSheets` on `ShadowRoot`                                                                 | `okdark:sheet` on the host, if it is in the page                                                             |
| `attachShadow` of `Element`                                                                                               | `okdark:root` on the host, retried while the host is not in the page (section 5)                             |

Events are plain `Event` objects without data. The engine treats them as hints and looks at the real
state itself (section 6, "Changes to a known sheet"). They bubble and are composed, so a listener on
the root sees them, and one on the document sees those from inside a shadow root.

**The engine asks, too.** Before it asks for a computed style it sends `okdark:style` to the
document (`freshStyle()` in `src/engine/style.ts`). The hook answers by calling
`document.getAnimations()`, which brings all styles up to date in the page's own world, so whatever
they need is loaded for the page, by its policy (PITFALLS.md P68). What `content-visibility` skips
is not brought up to date by that, so no element in there may be asked for its style (PITFALLS.md
P99). `isVisible()` says no for it without a look at its style. `isSkipped()` is for the places
where an element that is hidden for another reason counts too (R69, section 16): it goes up to the
first visible element, by the slots and hosts that an element is laid out in, and asks that one for
its `content-visibility`. A closed `<details>` and a closed shadow root count as skipped, because
the box that is skipped there is known to the browser alone. With an address in `detail` the hook
also tries it with `new Image()` and answers with `okdark:load` or `okdark:error` on the document:
may the page show such a picture (section 15)? No answer within 1 s is a no. After `document.open()`
the listener of the hook is gone. The engine then goes on without it.

**One event per burst.** 1000 calls of `insertRule` in a row are one event per sheet and kind. It is
sent in a microtask, so after the last call. An event at the first call came too early: the engine
could look between two calls and miss the second (PITFALLS.md P78). The two events on a shadow host
are sent at once, because a host can leave the page before the burst ends.

**The page notices nothing.** The script takes its own copies of the globals it needs when it
starts, passes results, errors and promises through, and catches its own failures
(`tests/browser/hook.spec.ts`).

The hook holds no part of the output gate: no judge, no scratch sheet, no random name. Those live
in the isolated world only (ARCHITECTURE.md section 8).

Why the `disabled` setter: a page that switches themes with `sheet.disabled = true` changes no
attribute, so no mutation record tells us. A disabled sheet has no mirror. For a `<link>`,
`disabled` is an attribute and needs no hint.

Verified in the spike: a MAIN world script registered by the extension runs under a page CSP of
`script-src 'self'`, its events reach the isolated world synchronously (2 events for 2 `insertRule`
calls, 1 for `attachShadow`).

Not hooked on purpose: `CSSStyleDeclaration` methods. They are on the hot path of every animation
library. A page that edits a rule through `rule.style.setProperty(...)` is not noticed until
something else triggers a walk of that sheet (limit L9). What it has edited before the engine sees
the sheet is in the mirror, and a later visit looks if it is still the same (section 12,
"Comparing"). The `MediaList` object of a sheet (`sheet.media.mediaText = ...`, `appendMedium`) is
not hooked either, with the same limit. An edit of a sheet that an `@import` holds
(`rule.styleSheet.insertRule(...)`) is seen only with the next edit inside an at-rule of the outer
sheet, which reads every import again. Not hooked and not measured: `appendRule` and `deleteRule` of
a keyframes rule, `disabled` of an SVG `<style>`, functions that the page saved before the hook came
late (section 4), and a root that `setHTMLUnsafe()` or a cloned template puts on an element without
`-` in its name after the look of section 5.

## 10. Native dark detection

Goal: a site that is already dark is left alone. Code: `src/engine/native.ts` and `start.ts`. Tests:
`tests/e2e/native.spec.ts` and 3 fixtures. F11 is dark: with the engine it is the same picture as
without it. F13 has a dark theme for a dark system. F53 switches its own theme while it is open, in
both directions.

Because dark colours map to themselves, a dark site already looks almost unchanged in smart mode.
Detection removes the remaining differences (borders, small lightness shifts) and the cost.

**The mirrors first.** They know from which colours of the page each colour of ours was made
(`sourcesOf()`, REWRITE-RULES.md section 13). So most light pages are known to be light without a
measure (`isSurelyLight()`). One of these is enough:

- the ground, of `body` or else of `html`, comes only from colours with an L of at least 0.35, and
  the page does not say that it is dark;
- there is no ground, the page does not say that it is dark, and the OS is not dark either;
- the text of `body` comes only from colours with an L of at most 0.6: nobody writes in dark letters
  on a dark ground.

A page says that it is dark with a `color-scheme` that names only `dark` (or holds a `var()`, which
is not known): in its `<meta name="color-scheme">`, in the `style` of `html`, or in a rule that is
for `html` (`isClear()` in `src/engine/start.ts`). Its light ground can be a mere edge, so it is
measured (DECISIONS.md, D59). A page that names both schemes does not say it.

On 30 real pages 133 of 137 looks, 94 of them in frames, were answered like this, and the measure
came to no other result (28.12.2026; one page was `mixed`, which counts as light).

**When** (`check()` in `src/engine/start.ts`; DECISIONS.md, D60). In smart mode from
`DOMContentLoaded` on. On a page that is left alone, because its site is known as dark, already
while it loads, in every frame until it can be judged: it can be a light page of that site, no
curtain covers it, and nothing else tells when it has got its colours. A page cannot be judged

- before there is a `body`;
- while the curtain is down: its colours are not those of the page. When the engine rests the
  curtain counts as lifted (PITFALLS.md P95);
- as long as nothing is painted and a `<link>` that the page uses has no style sheet yet
  (`isBare()`): the page has no colours then (PITFALLS.md P107).

A look that could not be made is owed (`isDue`), and is made after the next change to our sheets, or
at `load`. The question is asked right before a paint, because the browser needs the styles then
anyway (`inFrame()`: `requestAnimationFrame()`, in a hidden tab `setTimeout()`).

**Measure.** When the mirrors do not tell, in one task so that nothing is painted in between:

0. set `document.adoptedStyleSheets` to the page's own sheets and one scratch sheet:
   `*,*::before,*::after{transition:none!important}` and `:root{caret-color:canvas!important}`;
1. read the ground: `background-color` of `body`, else of `html`, else the canvas, which is what the
   scratch sheet has put into `caret-color`. A background counts from an alpha of 0.5 on;
2. read `color` of `body`;
3. sample a 5 by 5 grid of viewport points with `document.elementsFromPoint`, for each take the
   first element whose background counts, or the ground. When `html` has no background, the browser
   paints the one of `body` on the canvas. Then `body` is passed over, because its ground lies below
   everything, also below a layer with a negative `z-index` (PITFALLS.md P151). When `html` has one,
   nothing is passed over: beside a narrow dark `body` a light root is seen;
4. put our sheets back;
5. read one computed value again, then drop the scratch sheet.

Why steps 0 and 5: without them `getComputedStyle` returns the start value of a transition, and that
is our own dark colour, on every page that has `transition: background-color` on `body` or on a
panel. The verdict would be a false `dark` (PITFALLS.md P31). Measured on rossmann.pl: its consent
box (`transition: background-color 0.9s`) was `rgb(79, 79, 79)` 400 ms after the engine was applied
and `rgb(18, 18, 18)` after 3.4 s. The read in step 5 applies our sheets while transitions are still
off, so the page does not animate back. Side effect, accepted: transitions of the page that are
running at that moment end early. Shadow roots keep their mirrors meanwhile: what is in them counts
as its host.

**Verdict.** `dark` if the lightness of the ground (OKLCH L) is below 0.35, the body text lightness
is above 0.6, at least 70% of the grid samples are below 0.4, and the page is not light above or
below the window either. `light` if the ground is above 0.6. Otherwise `mixed`, which is treated as
light.

**Above and below the window** (`isLightElsewhere()` in `native.ts`; DECISIONS.md, D74). The grid
sees only what is in the window. By that alone a page with a dark first screen and white sections
below it would be left alone, and the sections would stay white. So a page that is dark so far is
asked for its wide parts: every element that is shown, fills at least half the width and a quarter
of the height of the window, and has a background that counts. The page counts as light there when
it can be scrolled to where half of the window is light. Then the verdict is `mixed`.

- The page is looked at in places an eighth of a window apart, from its top to its end (further
  apart when that would be more than 200).
- At each place the parts lie on each other in the order of the tree. A light one (above 0.6) makes
  as much of the width light as it is wide itself, a dark one takes as much away again. A place
  without a part counts as dark, and so does what is in the window now.
- The places of one window height are added up, wherever that window begins. Half of its area is the
  limit.

What does not count: small things like a white button, a light card with enough dark around it, also
when there are many on a long page, a light sidebar from the top to the end, a light part under a
dark one, one with no opacity, and one that lies beside the window. Until `56a80b3` the heights of
all light parts were added up over the whole page (PITFALLS.md P158).

**Which parts there are** (`wideParts()`). The `body` itself is no part: its colour is the ground.
What has an area and is less than half as wide as the window is skipped with all that is in it. What
is in an element can also be out of its flow, though: an app that is absolute, floated or fixed
leaves what is around it 0 px high, or as low as the menu above it. So 3 kinds of elements are no
parts but are gone through: one without an area, one without a box (`display: contents`), and one
that is wide and low. The last 2 only up to 3 of them in each other. What is in a low one is looked
at after everything else, so that a page of many low rows does not use up the number of elements
that are looked at. Only what is shown is asked for its style (PITFALLS.md P99). At most 500
elements are looked at, those in open shadow roots too. A light page never gets here, so only dark
ones pay for it, with every look. How much is not measured.

One light ground does not mean `light`: one with light letters (above 0.6) in a page whose computed
`color-scheme` is only dark. That is the edge of a dark page. There the samples and the rest of the
page decide: `dark` or `mixed`. A place without a wide part, which shows that edge, does not count
as light. The samples alone would not do, because many light pages begin with a dark part
(DECISIONS.md, D59). What this does not find: limits L42 and L43.

**Pages that turn their colours around.** Some pages make their dark mode with one filter over
everything, `html.night { filter: invert(1) hue-rotate(180deg) }`, and turn their pictures back with
the same filter on `img`. Their colours are light, and dark is what is seen. So every lightness of
the measure is read as it is seen when exactly one of `html` and `body` has a filter that turns
(`isTurned()` in `native.ts`, `inverted()` in `src/core/color/oklch.ts`). Two such filters cancel
each other. The page counts as dark and is left alone.

A mirror takes such a filter away (REWRITE-RULES.md R58), so with our sheets in the page it cannot
be seen. The mirror leaves the helper `--dm--turns` instead. When `html` or `body` has it, the
mirrors do not answer the question, and the page is measured. That is also the only moment to ask
for the filter itself: `measure()` gives back `{ verdict, turns }`. Until 29.12.2026 such a page
lost its filter, its pictures kept theirs, and photos came out as negatives. No such page is one
with a light layer in `mix-blend-mode: difference` over everything, which gets dark like any other,
and one that turns an element inside of `body` (limit L46). Test: "a page whose dark mode turns all
its colours around, but not its pictures" (DECISIONS.md, D68).

**Dark Reader in the same page.** It leaves a mark on `<html>` (`data-darkreader-mode`, `hasRival()`
in `start.ts`). The page is measured as dark and left alone, but the verdict is not stored: without
the other extension the page would be light. The status says `rival`, so the icon has its mark
(section 8), and the popup says that only one of the two should be on and does not offer to darken
the page. Test: "a page that Dark Reader has darkened does not count as dark by itself".

**Act.**

- Verdict `dark` in smart mode: switch to **native state**: remove mirrors, inline and attribute
  sheets, give back the pictures of the page (section 15), keep one rule
  `:where(:root) { color-scheme: dark }` (zero specificity, so any declaration of the page wins; it
  only darkens scrollbars and unstyled controls of a dark page that declared nothing). In a page
  that turns its colours around not even that stays: its light controls are dark ones when they are
  turned. Store the verdict (below).
- Next visit starts in native state: no walk. The curtain is adopted at document start as always,
  because the verdict is only known when the gate's read returns (5 to 124 ms). It is dark like the
  page, and it is dropped when the gate opens. The measure runs as soon as the page can be judged.
  If the verdict is no longer `dark`, smart mode starts at once: without a transition into our
  colours (section 5), and behind the curtain while a style sheet is awaited (section 3).
- Every frame measures itself. Only the top frame reads and stores the verdict of a host, and it
  stores none before `DOMContentLoaded`: what is judged while the page loads can be a part of it.
- The user can overrule per site: `leaveNative` or `forceSmart`, and the setting `detectNativeDark`
  switches detection off.

**Look again when the theme may have changed.** A cheap look comes first: in native state the
measure without the scratch sheet, in smart mode a comparison of five values with those of the last
measure (background of `body` and `html`, text colour, `color-scheme`, and whether the page is
turned around; where a transition is running, its end). Only a difference starts the full measure.
An earlier `mixed` and a look that is still owed do too.

For the full measure the browser works out every style twice, without our sheets and with them. A
`mixed` page is measured at each change of an attribute of `html` or `body`, and some set a class
there while the page is scrolled: about 250 ms each time on a page with 4000 rules. So after a
measure a `mixed` page has rest for 20 times as long as it took, and is measured once more at the
end of the rest if something asked for it (`isRested()` in `start.ts`). Another ground is no reason
to wait. Test: "a page with dark and light parts whose body gets another class all the time" in
`tests/e2e/native.spec.ts`.

| When                                                                                                                                                    | Delay                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| an attribute of `html` or `body` changes (theme toggles set a class or `data-theme`). Any but `style` has the buttons of section 16 looked at again too | the next frame, in native state none    |
| only `style` of `html` or `body` changes: scripts write numbers into it all the time                                                                    | 200 ms                                  |
| the colour scheme of the OS changes: always a full measure, our own dark scheme hides the difference                                                    | 100 ms                                  |
| the page has loaded (`load`)                                                                                                                            | the next frame                          |
| in native state a click, the end of a scroll (`scrollend`), or a navigation inside the document: each can lead to a light part                          | 300 ms                                  |
| in native state something comes into the page or goes, or an attribute changes anywhere in it                                                           | the next frame, and once more after 1 s |
| in native state a `<link>` has loaded                                                                                                                   | the same                                |
| in native state the tab is shown again                                                                                                                  | the same                                |

**What comes into a dark page** (`mayTurn` and `mayMove` in `start.ts`). A splash screen gives way
to a white app. A white view follows a click, but its style sheet needs 1 s. Neither changes an
attribute of `html` or `body`, and the look after the click comes too early. A page can also turn
light by itself: with a `data-theme` on an element inside, a `data-state` or a style. So in native
state one `MutationObserver` on the document says when nodes come or go and when an attribute
changes, and a listener hears the `load` of every link. The look is made in the next frame, before
the new part is painted, so nobody sees it light. One more is made 1 s after the first change, when
things have settled. Where something changes all the time, looks get rare: after each of these there
is a pause of 100 ms, then of 200, 400 and so on up to 5 s. There are 2 such rows of pauses
(`turns()`). One is for nodes, `class`, `hidden` and `data-*`. The other is for every other
attribute, because scripts write a `style` in every frame to move things, and a switch of the theme
must not wait for that. The price: in a page where something moves all the time, a part that turns
light by its `style` alone can be seen light until the next look, at most 5 s. A click, the end of a
scroll and a navigation begin anew without a pause, and a link that has loaded is looked at during a
pause too. A tab in the background is not looked at until it is shown. The observer is on in native
state only, and only where the page is asked for its verdict: with `leaveNative`, or without
`detectNativeDark`, there is none. A dark page in which nothing happens has no timer and no loop.
Test: "a dark page that turns light without a click" in `tests/e2e/native.spec.ts`.

**Storing the verdict.** Not in the cache record and not in `settings`. The engine of the top frame
sends `verdict.put { v }` to the worker. The worker writes `verdicts[<hostname of sender.origin>]`
in `chrome.storage.local` under the key `verdicts`:
`Record<string, { v: 'dark' | 'light'; at: number }>`, at most 500 hosts, the oldest `at` dropped
first. The gate reads it together with the settings (section 4), so detection does not depend on the
cache of M6. The engine sends a verdict only when it differs from what the gate read: a first
`light` is not stored, a missing entry means light. While Dark Reader is on in the page it sends
none.

## 11. Invert mode

The fallback for a site where smart mode fails. One sheet (`src/engine/invert.ts`):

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
into scrolling ones. `picture` is not in the list: an `img` inside it would be inverted twice. Every
frame runs the same sheet (section 4, step 4), and the sheet of the parent re-inverts the `<iframe>`
element, so a frame is not inverted twice. The user picks it per site in the popup. It is never
switched on automatically in v1. Pictures are not looked at in this mode: the sheet turns them back,
so they look as on the page. `tests/e2e/whole.spec.ts` switches a page to it and back.
`node harness/score.mjs --as=invert` scores a page in it (TESTING.md, section 5). F02 passes. F12
does not, and that is the mode itself: it turns the dark parts of a page light. There 69.1% of the
window is light with it, and 30.3% without okdark (29.12.2026).

## 12. Cache

What the engine writes for a sheet is kept for the next visit, so that a later visit walks only what
is new. Where it lies and who may read it: ARCHITECTURE.md, section 6. Code: `src/engine/cache.ts`;
`idOf()`, `earlier()`, `take()` and `note()` in `src/engine/sheets.ts`;
`src/background/cache-db.ts`. Tests: `tests/e2e/cache.spec.ts`, `tests/browser/cache-db.spec.ts`,
`tests/unit/engine/cache.test.ts`. What it costs and what it saves: STATUS.md, "Cost". Record of one
origin:

```ts
type CacheRecord = {
  v: 1;
  build: string; // extension version, a different build invalidates the record
  browser: number; // major version of the browser whose parser judged the templates
  at: number; // last use: the newest `at` of its sheets
  sheets: Record<
    string, // the key of a sheet
    {
      fp: string; // its print
      tpl: string; // its template (REWRITE-RULES.md, section 13), packed. '' for a text seen once
      at: number; // last use of this entry, set by the worker
    }
  >;
};
```

**Key and print.** The key finds a sheet, the print says whether it is still the same:

| Sheet                                                            | Key                                                                                                                                                            | Print (`fp`)                                                                                                                                                                                                                                                          |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a linked one with rules that the page may read                   | its address                                                                                                                                                    | a hash, and the size of the file (`decodedBodySize`). In the hash: the number of rules, and of the first, the middle and the last one the selector, the number of declarations and 3 of these, and the same of the rules inside. Of an at-rule without rules its text |
| a `<style>`                                                      | `s:`, the hash of its text, and the folder of the document when the text has an address that counts from there (`RELATIVE` in `sheets.ts`), else only the site | the same hash of its rules, without a size: script can have changed them, and the text does not say so                                                                                                                                                                |
| a linked one with hidden rules (of another origin, without CORS) | `h:` and its address                                                                                                                                           | empty: its text tells later                                                                                                                                                                                                                                           |

The hash (`src/core/hash.ts`) is quick and keeps no secret: two texts with the same one can be made
on purpose. All that comes of it are wrong colours on pages of the same origin.

No key holds the address of a page. Until 29.12.2026 that of a `<style>` did as soon as there was a
`url(` in the text, so every article of a site had entries of its own (DECISIONS.md, D69). A file
that has another address at the next visit is not found again (limit L47).

**Not kept:**

- sheets that script has changed, sheets with `@import`, empty ones, constructed ones, the `<style>`
  of an SVG and a `<style>` without a text: they have no key;
- what the browser could not load: that is no sheet without rules;
- sheets with a rule that could not be walked (`errors`);
- sheets with a template of less than 1500 characters, because a walk is as quick. Unless the page
  would have to wait for their text on every visit: their rules are hidden, or they have lost a
  shorthand (section 6). The number of rules says little: a theme file is often one rule with
  hundreds of variables (DECISIONS.md, D62);
- anything in a private window. The cache is not even asked there.

**Asking.** The top frame sends `cache.get` when smart mode starts, so right after the gate has
opened. A frame inside sends it with its first sheet that has a key. Each document asks once. The
answer is the whole record of the origin in one message (DECISIONS.md, D57). Its templates are
unpacked off the main thread: at once the ones that were used last, up to 600 000 characters of
packed text, the others when a sheet asks for them.

**Using.** What fits by key and print, and by level (section 6, "Copies of a sheet"), is rendered
with the colours of now and adopted, without a walk. The document then knows about the names of
variables what it would know after a walk.

- A sheet with rules that can be read does not wait for the answer. Its walk begins at once, and is
  dropped when the answer comes in time (section 6, "Time slicing").
- A sheet with hidden rules waits for the answer, and gets its mirror as soon as the browser has
  the sheet. The proof that the browser may have the file, its `load` event, is not waited for: when
  it was stopped instead, the sheet counts as `empty` and the mirror goes (section 6, "What may be
  asked for"). Its text is asked for in a task with the priority `background`, and only to compare:
  when its hash is another one than the kept one, the sheet is walked.

**Storing.** 1 s after the page has loaded, or 5 s after the first sheet when it does not finish
loading. One sheet after the other, the one with the most rules first, because the page can be left
at any time. Each is packed (`deflate-raw`, then base64) and sent in a message of its own. Before
each one everything else in the page goes first: `scheduler.postTask()` with the priority
`background`, and not `requestIdleCallback()`, which never comes on a page that animates all the
time (PITFALLS.md P103). The text of rules is read for at most 8 ms in one go. A text in the page
can be another one on every visit. So the first time only its key is stored, with an empty `tpl`,
and its template when it comes a second time. A template of 30 000 characters or more is kept at
once (`LONG` in `cache.ts`): to walk it again takes longer than to keep it for nothing.

**Comparing.** The print of a linked file does not see an edit in the middle that leaves its size as
it was. So the hash of the whole text is kept as well, and when the page rests it is compared: for
each sheet that came from the cache and whose file came over the network (`transferSize` above
`encodedBodySize`), or that was used last more than 1 hour ago. And for every `<style>` that came
from the cache: script can have changed the colours of a rule before the engine saw it, through
`rule.style`, and neither its text nor a report says so. When the hash differs, the old entry no
longer counts and the sheet is walked (`save()` in `src/engine/cache.ts`). What is stored then
depends on the sheet:

- a linked file, or a text in the page with a template of 30 000 characters or more: the new
  template, at once;
- a shorter text in the page: only its key, with an empty `tpl`, as if it had come for the first
  time. The next visit walks it again and stores its template, and the one after that uses it.

The second is on purpose. A text whose rules script changes to something else on every visit would
show the colours of the visit before each time, until the page rests. Like this it can happen at
every second visit at most (`tests/e2e/cache.spec.ts`, "a text in the page whose rules script
changes to something else on each visit").

**Last use.** The keys of the kept sheets that the page has used go into one last message (`used`).
Not those that were used within the last hour too, unless they had to be compared. The worker sets
the time with its own clock. Like everything in `cache.put`, the keys can touch only the record of
the origin that has sent them.

**Judged by one parser.** A template holds only text that the output gate let through, and for some
of it the browser's own parser was the judge (REWRITE-RULES.md R52). Another browser version may
read a text differently. So a record is bound to the major version of the browser as it is bound to
the build: a record of another one is ignored and built again. An install and an update, of the
extension or of the browser, empty the store. A parameter change needs no new check, because
parameters change only numbers inside our own text (REWRITE-RULES.md, section 13).

**Limits.** Sizes are characters: key, print and packed text of an entry. They stand in
`src/background/start.ts`, and every write of the worker keeps them:

- one origin holds at most 2 MB, which is 3 times the largest page measured (GitHub: 682 KB). Over
  the limit the entries with the oldest `at` go first. An entry that alone is over the limit is not
  stored;
- the whole store holds at most 64 MB. Over it whole origins go, the one with the oldest last use
  first;
- the worker keeps the size of each entry next to the record, so it does not read templates to
  count;
- dropping costs only time: a sheet without an entry is walked again.

**Deleting by hand.** "delete what is kept" on the options page (message `data.clear`) empties the
store and the list of hosts that are dark by themselves (section 10). A verdict that is being
written is waited for, so it cannot come back. The settings stay. A page that is open keeps what it
has in memory and can store it again. Test: "the options page deletes what is kept about the pages,
and no setting" in `tests/e2e/worker.spec.ts`.

## 13. Frames

- The two scripts run in every frame, including `about:blank`, `srcdoc` and `blob:` frames
  (`matchOriginAsFallback`).
- Every frame decides by the **top** origin's site rule, so a page and its embeds switch together
  (DECISIONS.md, D63). Chrome picks the frames that get the scripts by the address of the frame
  itself. So an embed from a host that is on starts the engine on a page that is off, reads the top
  host and stops.
- The other way round, an embed from a host that is off, or not on the list in list mode, gets no
  script from Chrome on a page that is on. The engine around it asks for the scripts (`startFrame()`
  in `src/engine/start.ts`): when an `<iframe>` has loaded, and for all of them after a change of
  the settings, it takes the host of the address in `src`. Only a `load` of the browser itself
  counts (`isTrusted`): a page can send that event to its frames as often as it likes ("an event
  that a page makes up does not ask for the scripts of its frames" in the same file as below). If
  the settings say `off` for that host, it sends one `frames.start` for all such frames within 50
  ms. The worker asks every frame of the tab if it has an engine and injects both scripts into those
  that have none (`injectIntoFrames()` in `src/background/inject.ts`). Test: "a frame has the state
  of its page, whatever the list says about its own site" in `tests/e2e/worker.spec.ts`.
  - It is dark only after its `load`, so it can be light for a moment (section 14).
  - A frame whose address is on, and that is sent on to a host that is off, is not noticed.
- A frame created and scripted synchronously by its parent may get the hook too late (Chrome
  injects into such frames after the parent's script continued). The engine still reconciles on
  its first run, so the result is correct, only the first paint of that frame may flash.

## 14. What can still flash, and why it is accepted

| Case                                                                                               | Result                                                                                                                                                                     |
| -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| first visit, cross-origin sheet without CORS, or a sheet that lost shorthands                      | curtain (uniform dark) until the browser has loaded the sheet and we have its text. The two run in parallel when we may ask at once (section 6)                            |
| cross-origin sheet without CORS that is found after first contentful paint                         | original colours for the length of our fetch, or for what it lags behind the browser's own load when we may ask at once                                                    |
| first visit, walks that take more than 40 ms together                                              | curtain for the sliced walk                                                                                                                                                |
| huge sheet that arrives after the curtain is gone                                                  | original colours until its sliced walk ends                                                                                                                                |
| a page turns from dark to light, and its style sheet takes more than 1500 ms                       | curtain for these 1500 ms, then the page's own colours until the sheet is there and walked                                                                                 |
| a later visit, a linked file with an edit in the middle and the same size as before                | the colours of the last visit for the rules that have changed, until the page rests (section 12)                                                                           |
| `push()` into an `adoptedStyleSheets` array that the page read long ago                            | that component stays light until the next trigger                                                                                                                          |
| subframe scripted synchronously by its parent                                                      | one light frame inside that subframe                                                                                                                                       |
| an embed from a host that is off, or not on the list, in a page that is on                         | its own colours until it has loaded and the worker has started our scripts in it (section 13)                                                                              |
| backgrounds inside a shadow root while the curtain is on                                           | the page's colours until the root is reconciled, before the next paint for a readable sheet                                                                                |
| the page's own `!important` in a layer, in a `style` attribute or in a rule with more than 3 ids   | the curtain does not cover that element                                                                                                                                    |
| a dark logo, a drawing on a white plate, a light photo under text                                  | as the page shows it until it was looked at: after `DOMContentLoaded`, while idle, and after the file has arrived. That was 1 or 2 frames in fixture F60 and 3 to 5 in F62 |
| a button that comes into view over a dark part which it is not in, a picture beside it for example | our colours until the look after it is in view (section 16)                                                                                                                |
| the page puts another picture into an `<img>`                                                      | the new picture as it is, until it was looked at                                                                                                                           |
| the style sheet of another site imports from a third site that the page has not used               | its rules stay light (limit L34)                                                                                                                                           |

## 15. Pictures

What a picture is and what it becomes: REWRITE-RULES.md, section 18. This section says when, where
and within which limits. Code: `src/engine/images.ts` and `src/engine/written.ts` in the page,
`src/background/images.ts` in the service worker, `src/core/images` for the pixels. It runs in smart
mode only, and only with the setting `processImages` on ("pictures, icons and charts too" on the options page). Tests:
`tests/e2e/images.spec.ts` and the fixtures F60, F61 and F62.

**The order.**

1. **Start.** After `DOMContentLoaded`, in an idle callback with a timeout of 1 s (`imagesLater()`
   in `src/engine/engine.ts`). Before that nothing of this section exists in the page, no observer
   and no listener: the colours of the page come first (DECISIONS.md, D47).
2. **An `<img>` is found** by one `IntersectionObserver` with a margin of half a view, which gets
   every `<img>` of every root. It is looked at when it is near the view, at least 8 px wide and
   high, and complete. The `load` event of an `<img>`, heard on the root, puts it under observation
   again. So a picture that comes late is found, and one that the page exchanges too. It goes on to
   step 4 when its address says that it can be a drawing (R60), or when the page has written on it
   ("Text on a picture" below), and unless a filter of the page changes it already.
3. **A background is found** through its `url()` token. A walk notes every token that it writes
   (`tokens` in `src/engine/sheets.ts`), and most of them stand in rules that no element of the page
   needs. Two things show that one is in use: an element shows it, or the browser says that it has
   loaded the address (`PerformanceObserver`, entries of the type `resource`). For the first, the
   rules with a token are gone through in idle callbacks: up to 4 elements of each selector that can
   be seen are asked for their computed `background-image`, `::before` and `::after` too. A turn
   takes as long as the browser is idle, and at least 4 ms, so that a page that is never idle gets
   on as well, and a search always goes to its end. After it the page has rest for 20 times as long
   as it took. New tokens do not wait for that. While a picture is turned (R69) a changed sheet
   starts a search too, and so do new elements as long as a rule with such a picture has none. When
   nothing of this happens nothing runs. An address with `data:` is taken without a search, and one
   that may not be asked for (section 6) waits until something was loaded from its origin.
4. **It is asked for.** The file of a background, and of an `<img>` that the page has written on, is
   loaded in the tab first (`new Image()`), because a style sheet names files that are not there,
   and files that a blocker stops. Then the engine sends the address, two facts, is it called a logo
   and is it the ground of something, and the colour parameters of the page (`image.get`), and the
   service worker answers with one of these:

   | Answer   | Meaning                                                                                    | What the engine does                                                       |
   | -------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
   | `same`   | the picture stays. `light` says how light it is                                            | a light picture with text on it gets its shade (R67)                       |
   | `png`    | new pixels, how wide they are, and what `own` says                                         | shows them                                                                 |
   | `svg`    | the text of the new drawing, and what `own` says                                           | shows it                                                                   |
   | `own`    | the page may not read the file. `turns` and `dims` say what can be done to its own picture | does it, or leaves it (R69)                                                |
   | `ask`    | a file of the page's own host                                                              | reads it in the page and sends it (`image.make`)                           |
   | `source` | an SVG file of another host: only a document can draw it. `open`: may the page read it?    | draws it on a small bitmap and sends both, and `open` again (`image.make`) |

   The worker loads files of other hosts itself, without credentials, and the engine reads files of
   the own host with `fetch(..., { cache: 'force-cache' })`, so out of the HTTP cache.

5. **It is looked at in the worker**, so that the page has no work with it: its size is read from
   the file (`src/core/images/size.ts`), then it is decoded with `createImageBitmap`, drawn on an
   `OffscreenCanvas`, judged (R61) and coloured (R62 to R66). An animated file is known by its bytes
   and stays.
6. **An SVG file is drawn in the page.** `createImageBitmap` cannot decode an SVG in a worker
   (**verified**). So the engine puts the text into a `new Image()` that is in no document, with a
   `data:` address, and draws it on a canvas with a long side of 256 px. A long and thin drawing is
   drawn larger, until its short side has 128 px, up to 1024 px.
7. **It is shown** by the rules of R68: the new picture becomes the value of a custom property,
   which an `<img>` gets by a rule in the sheet `images` of its root and a background in its mirror.
   Pictures that are ready at about the same time are written together, in an idle callback with a
   timeout of 500 ms. No mirror is written again. A light picture under text gets its shade (R67),
   an `<img>` as a filter in the same sheet. For a file that the page may not read R69 says what
   happens instead.

**Text on a picture** (`src/engine/written.ts`). A background has its text inside. An `<img>` has
none, and many pages paint their photo on an empty element that lies behind the text. So for a
picture of at least 200 by 80 px the engine looks for text around it (`isWrittenOn()`): in up to 5
elements above the picture, at the first 40 pieces of text in each. A piece counts when all of this
holds:

- the middle of its box is inside the box of the picture, and it can be seen;
- its colour is light now and was dark on the page: a lightness between 0.7 and 0.94, which is where
  the role `fg` puts dark text. Whoever writes in a dark colour on a picture does it where the
  picture is light. White text is not one of them: it has a dark place already;
- nothing lies between: neither the text nor an element around it, up to the common one, has a
  background picture or a colour with an alpha above 0.5.

An empty background is asked in the same way, and one that has text in it gets its shade whatever
the colour of the text is. The look happens once, when the picture is found. Text that comes later
is not noticed: for an `<img>` until it loads again, for a background until the page does.

**What the search costs.** On a page with 400 rules for icons, 2500 icons and a new element every 50
ms the main thread was busy for 200 ms of every second, and for 123 ms without okdark. It was 654 ms
when every new element began the search again (29.12.2026).

**The policy of the page.** A page can name the hosts of its pictures (`img-src` in its Content
Security Policy). Then the browser refuses a `data:` or `blob:` picture in a sheet of ours, and
every refusal is an error in the console of the page. So the hook tries each kind of address once,
with a picture of 1 pixel (section 9), before the first copy is made: `data:` first, because more
pages allow it, and `blob:` only when `data:` is refused or the file is larger than 64 KB. When
neither is left the page's own picture is changed in place (R69). Such a page gets 2 errors in its
console, one that refuses only `data:` gets 1 (`tests/e2e/images.spec.ts`, "a page that allows
..."). Of 70 pages 42 have a policy for pictures: 15 of them refuse `blob:`, 5 refuse both (read
with `curl`, 28.12.2026).

Everything else here was tried under a strict policy too, `require-trusted-types-for 'script'`
included, and needs no right of the page (fixture F61/strict).

**Limits.** Beyond them a picture stays as it is.

| What                                               | Limit                                                                                                                           |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| pictures of one document that are looked at        | 500, at most 4 at the same time                                                                                                 |
| a file                                             | 2 MB                                                                                                                            |
| an address                                         | 32 KB (8192 characters where it is sent to the worker)                                                                          |
| the addresses of pictures that can get another one | 4 000 000 characters in all. After that a new address keeps the picture of the page: a page can make a new picture every second |
| pixels that are decoded                            | 24 000 000, and none when the size of the picture is not found in the file                                                      |
| pictures that are decoded at the same time         | 3, over all tabs                                                                                                                |
| pixels that are recoloured                         | 2 000 000. A larger picture is only looked at, in a size of 512 px                                                              |
| the text of an SVG                                 | 256 KB                                                                                                                          |
| a copy under a `data:` address                     | 64 KB. A larger one gets a `blob:` address                                                                                      |
| `<img>`                                            | 8 px wide and high at least                                                                                                     |
| elements of one rule that are looked at for R69    | 50                                                                                                                              |
| a picture that gets a shade                        | 200 x 80 px at least, with text in it or on it                                                                                  |
| text on a picture that is looked for               | 5 elements around it, 40 pieces of text in each                                                                                 |

**Other colours in an open page.** A preset or the darkness can change while a page is open. The
filters (R67, R69) stand in the sheet `images` of each root and follow at once, without a question
to the worker. The sheet with the pictures waits until the settings have been at rest for 300 ms,
because the darkness can be dragged (`renew()`). Then every picture that we have made is asked for
again. The old one is shown until the new one is there, so no frame shows the light one of the page.
A `blob:` address is given back when the sheet no longer names it.

**Every file once.** A document asks once for each file, use (logo or not, a ground or not) and set
of colour parameters. The worker does one job per picture at a time and keeps its answers for the
browser session in `chrome.storage.session`, so in memory and never on the disk. The key holds the
use, the parameters, the origin of the document and the address: one origin never gets what was
answered to another one. Not kept: an answer of more than 512 K characters, a failed connection and
a timeout (they are tried again), anything from an incognito window or for a document without an
origin of its own. When the store is full the answers for all pictures go. The answers belong into
the cache record of M6 later (**designed**).

**Off.** With the setting switched off on an open page, in invert mode, in native state, when the
site is switched off and when the engine gives up, the observers and listeners go, the rules and the
new pictures go, `blob:` addresses are given back (`URL.revokeObjectURL`) and the mirrors are
written with the addresses of the page. A picture that is still on its way is dropped when it
arrives. An error in one picture is no error of the engine: that picture stays as it is.

**In a test build** the mark `images` says when the work began, also when there was none, and
`work.open` how much is left: jobs that wait or run, a search that is not at its end, pictures that
wait to be shown. The harness takes a page for settled only when it is 0 (TESTING.md, section 5).

## 16. Parts that keep the colours of the page

Product rule 3 leaves a dark part of a light page as it is. What stands on it was made for it, so it
has to keep its colours too: a white button on a dark blue header would become as dark as the
header. On GitLab the contrast of such a button to its ground was 17.1, and 1.0 after us. The same
goes for what a page draws there: a white line, the dots of a slider, a label, a logo, a picture
with dark or light lines.

What is written: REWRITE-RULES.md, section 19. This section says which elements are looked at, when,
and within which limits. Tests: `tests/e2e/keep.spec.ts`, fixtures F12 and F63. Code, with
`src/core/color/contrast.ts`:

| File                    | What it does                                                                      |
| ----------------------- | --------------------------------------------------------------------------------- |
| `src/engine/keep.ts`    | when there is a look, which buttons keep their colours, and all the rules         |
| `src/engine/drawn.ts`   | which lines, rings, dots, labels, drawings and pictures do                        |
| `src/engine/grounds.ts` | the walk over the page, and what an element lies on                               |
| `src/engine/places.ts`  | the selectors (R75)                                                               |
| `src/engine/style.ts`   | the style of an element, with the colours that it has when nothing fades any more |

**One look for all of it.** The look walks over the page once, then takes the buttons, then what is
drawn. All new rules are written together, so the browser works out the styles of the page once more
and not once for each.

**In turns** (`go()` and `goOn()`). A look is a generator. After 8 ms (`TURN`) it stops at the next
place where it can, the page has its turn, and it goes on with `scheduler.postTask()` and the
priority `user-blocking`. It can stop after every 50 elements of the walk, after each kind of button
and each kind of shape, and before the new rules are shown. A step in between is not cut, so a turn
can take longer: up to 18 ms on ikea.com. What the look knows waits with it (`Memo`), and the page
can change in the meantime:

- What comes while a look waits is for the next one.
- A ground is asked again before a rule for what is on it is written. When it paints something else
  by now the rule is not written (`isStill()`).
- When the page was scrolled the boxes are read again.
- After a look at everything the styles are compared with those from its start. When they are
  others, everything is looked at again.
- When the curtain is down again the look is given up. Everything is looked at when it is gone.

**Colours at the end of their fade** (`readFades()` and `styleOf()`). Our own sheets set off every
transition of a page: when the curtain goes or a mirror comes, a header with a `transition` moves
from the colour of the curtain to its own. A look in the same frame would read the start of that
(PITFALLS.md P161). So in every turn each root is asked once for its running transitions, and in
place of the value of the moment the last keyframe counts. A text colour that is inherited follows
the element that fades, and so do lines and drawings in `currentcolor`. The fades themselves are not
touched. Section 10 reads the same way (`settled()`).

**The walk** (`walk()`). Elements in the same place, with the same name, `class`, `id` and `style`,
look alike: they are one kind. "In the same place" means that their parents are of one kind too.
Only the first of a kind that is shown is asked for its style, and the others get its answer.
Without `style` in that list 12 elements on GitHub and 54 on Atlassian had a wrong answer, with it
none on 10 pages (29.12.2026). The boxes of all that is painted are noted as well. So it is known
where something can lie below an element that the element is not in, and only there the browser is
asked (`elementsFromPoint()`). A button below the fold gets its rule at once for this reason, and
not when it comes into view. A look walks over at most 10 000 elements (limit L50).

**Which buttons.** `a`, `button`, `summary`, `[role=button]`, `input` of the types `submit` and
`button`, and the fields `input`, `select` and `textarea`. A kind is wider here than in the walk:
the same name and classes, in a parent with the same name and classes. Of each kind only the first
ones are looked at. The box of a button is the button itself or, when it paints nothing, the only
element in it, at most 2 levels down. A `::before` or `::after` that covers it counts as its box
too. A link without a box is no button, and neither are the others of its kind.

**What is drawn** (`shapesIn()`): borders of at least half a pixel, outlines, shadows and gradients
of an element and of its `::before` and `::after`, small filled boxes, inline drawings, and
pictures. One of each kind of the walk is looked at, of the `<img>` all. What is in a button or a
label that keeps its colours has them already. A colour counts only if it can be one of ours,
because then the page had another one (`isOurs()`).

**Pictures.** A picture counts when it is not the one of the page: one that we have made, or the
page's own that our filter has turned (`changeOf()` in `src/engine/images.ts`). It can be the
background of an element, the one of its `::before` or `::after`, or an `<img>`. On a ground that
stays the page's own comes back (R79). How often another picture was shown or one was turned is
counted (`picturesShown()`, PITFALLS.md P159), and a new number is a reason for a look at
everything.

**What the page turns around** with a filter is not looked at. The mirror has taken the filter away
(R58), so a drawing that was dark and turned to white would be dark on dark in its own colours. The
mark for it is `--dm--turns`. A picture gets its filter back together with its own colours, so only
one that lies in an element that is turned is left out.

**What it lies on** (`groundOf()`). First the nearest element around it that paints something: a
colour with an alpha above 0.5, a gradient, a picture. Then what lies below its middle, when the
walk says that this can be something else: a page can put a button over something that it is not in.
The browser knows that only for what is in view, and it is asked in the root of the element
(`elementsFromPoint()`, PITFALLS.md P101). The first element there that paints something, is not in
the button, does not hold it and reaches around it on all sides is its ground.

What hangs over the edge of something, like a label on the corner of a card, has no ground that goes
all around it. If it is a label, the ground is what stays on at least 3 of its 4 sides
(`groundBeside()`).

**Does the ground look as on the page?**

| Answer           | When                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| yes              | its colour is one that a light ground never gets from us: darker than what white becomes, or one with an L above 0.5 that we leave as it is. Or all colours of the page that become this one were about as dark, less than 0.06 of L lighter. Or it is a photo that we have not changed, as an `<img>` or as a background                                                                                                               |
| no               | the colours of the page that become this one were lighter, or it is a photo that we have made darker                                                                                                                                                                                                                                                                                                                                    |
| the text decides | some of these colours were lighter and some were not. Or none is known, because the colour is a light one that has no mirror yet, or one of the page's own `light-dark()` (PITFALLS.md P106). A text colour of the ground that is light now and was dark says no, one with an L of 0.94 or more says yes. The text colour of the page itself says nothing: a page that has set none has the white of our dark scheme (PITFALLS.md P137) |
| most likely no   | some were lighter and some were not, and the text does not tell: most of a page that is not left alone was light                                                                                                                                                                                                                                                                                                                        |
| not known        | none is known and the text does not tell either. Or the background there is a picture of ours that has a light plate or was mixed with black for a text (R67), or a drawing whose colours were changed in the sheet itself (R45). Nothing is done                                                                                                                                                                                       |

A background picture of ours with nothing behind its lines is no ground: what lies below it is asked
(`lookAtPaint()` in `src/engine/grounds.ts`).

The colours of the page that become one of ours come from `sourcesOf()` (REWRITE-RULES.md, section
13), as in section 10.

**One rule for all of them.** A rule belongs to a selector, not to an element, so that a button that
comes later has its colours at once. It is written only if every button that was looked at, and that
the selector matches, wants it. A rule for what is on one ground is also tried on everything that
the walk has met and that its selector matches: none of it may lie on a ground that we have changed.
What is not known does not count against it. A look at new elements has met only those. So before it
keeps a new rule it asks the root for everything that the selector matches, 60 visible ones at most
(`isAllKept()`). When one of them is not in view and its ground is not known, the rule waits for a
look at everything, which is asked for then. A rule that fails this is left out (`unfit`) and tried
again at the next look at everything: the photo under another label can have come later. The rules
that are there are tried again in every look: when what they are for lies on a ground that has
changed by now, they are taken back (`review()`). A rule for a ground that was as on the page also
goes when that ground shows another picture now (`isDimmed()`), because the pictures of a page
change one after another. Which rules there are and which were left out or refused is known for each
root apart (`knownOf()`): components often have the same selectors on other grounds.

**The text in it.** When a new rule is there, the first text in a button or label that it is for is
read again. If its contrast is below 2.5, it mostly has its colour from outside of the button, where
it is light now. Then it gets the colour that it had on the page. If that does not help, the rule is
taken back and refused: it is not tried again.

**What would be harder to see.** A dark tick on a strong blue is not a shape that was made for a
dark ground, and the blue is a little darker with us. So a new rule for a shape is taken back and
refused when 3 things hold: the best contrast of its colours to the ground is below 3, it was better
with our colours, and it is more than 0.05 below the one on the page (`isWorse`). Not asked for
lines and rims that get a fixed colour (R78), and not for pictures.

**When.** Before a paint (`requestAnimationFrame()`), where the browser needs the styles anyway, and
never while the curtain is down.

- **Everything** is looked at when the engine starts, when something has changed that can change a
  ground (a mirror that was written, an edit by script, the parameters, a new picture, the number of
  sheets in a root), and when an attribute of `html` or `body` other than `style` has changed. After
  such a look the page has rest for 20 times as long as it took. When the next one finds the same
  styles as the last, the rest doubles, up to 1 s: some pages change a class of `html` all the time.
  A mirror counts and not a walk: one from the cache needs no walk, and one that is walked in slices
  comes later (PITFALLS.md P108).
- **Everything** too when a photo or a dark part that had no opacity gets it: its ground is one only
  from then on. The end of the transition or of the animation tells (`waitForLight()`).
  `transitionend` does not leave a shadow root, so in a component such a photo is found only by a
  later look.
- **Some of it** in between. After such a look other classes, and changes around a ground, lead to
  the next one only after a rest of 20 times as long as it took. A dark part that script gives
  another colour in every frame would stop the page without that:
  - new elements, unless the page has removed them again;
  - what is in a part whose class has changed. These parts are watched (`watch()`): the ground of a
    rule of ours, where only another colour counts and not every new class; parts that are `fixed`
    or `sticky`; parts that lie on something that they are not in; and what has a line or a rim of
    its own;
  - an element that gets another class, when a rule asks for exactly the classes that it had (R72
    for a strong colour, R73, R77 to R79). Such names are noted (`pin()`), and when the element is
    in a button the button is looked at. When there is no rest it happens before the next paint, so
    nobody sees the colours in between (PITFALLS.md P160);
  - an element that loses a class, when a selector of ours names it for a ground or for a step
    between: the rule does not fit any more. These names are noted too (`loose` in
    `src/engine/places.ts`). A class that is only added changes nothing there;
  - a ground with rules for what is on it, when it paints something else than before, with all that
    is in it, components too (`reviewGrounds()`). What changes it can be far away: a class, a
    `data-theme` or a variable in a `style`. So all attributes of the ground and of everything that
    it is in are watched. When the ground changes slowly, the colour at the end of its transition
    counts. After changes that meant nothing to any ground there is a pause of 50 ms, and twice as
    long each time, up to 1 s: some pages move something all the time;
  - a part that turned dark with us and has something on it that did too, when script gives it a
    dark colour of its own: what is on it gets the colours of the page back. It is watched like the
    grounds above (`watchLight()`). The walk has the answers already, so it costs no question about
    styles;
  - what was out of view, once 60% of it is in view (`IntersectionObserver`), and parts that were
    not shown at all, a closed menu or the next slide, as soon as something of them is.

**No fading.** Without help a button with a transition would fade from our colours to those of the
page. So new rules come together with a sheet that switches the transitions of these buttons off. To
take it away is one more change of a sheet, which can cost a pass over the whole page (PITFALLS.md
P163). So it goes together with our next change of a sheet in a later frame (`letMoveToo()`). If
there is none it goes when the page is idle, 1 s later at the earliest (4 s while the page is
loading), and after 4 s more in any case, because a page that animates all the time is never idle
(PITFALLS.md P103).

**Limits.**

| What                                                      | Limit                                                                                                                                                                                             |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| elements that one look walks over                         | 10 000                                                                                                                                                                                            |
| the time after which the page has its turn                | 8 ms                                                                                                                                                                                              |
| elements of one kind that are looked at                   | 12, of buttons among the first 60                                                                                                                                                                 |
| elements that a new rule is tried on                      | 60 that are visible, in a look at new elements                                                                                                                                                    |
| hidden ones of a kind that are waited for                 | 3                                                                                                                                                                                                 |
| what is waited for at a time                              | 300 elements out of view and 100 parts that are not shown                                                                                                                                         |
| photos and dark parts without opacity that are waited for | 50, each of them once                                                                                                                                                                             |
| names with their classes that are noted                   | 5000 in each of the 2 lists. Above that they are forgotten, and the list begins again                                                                                                             |
| parts that turned dark and are watched                    | none is added once 500 grounds are watched                                                                                                                                                        |
| the box of a button                                       | 8 to 100 px high, up to 520 px wide                                                                                                                                                               |
| elements in a button that keeps its colours               | 30                                                                                                                                                                                                |
| a label or a dot                                          | up to 72 px high and 19 200 square px large, or up to 4 px thin, with at most 8 elements in it                                                                                                    |
| parts of a drawing that are asked                         | 12 that are not written alike                                                                                                                                                                     |
| names in a selector                                       | 4 steps up, 8 classes for each                                                                                                                                                                    |
| the class text that a selector may hold                   | 2000 characters                                                                                                                                                                                   |
| rules in one root                                         | 500. Above that a look takes out those whose elements the page has removed (`dropOld()`), and searches for 50 at most. When that is done the limit is twice the number that is left, at least 500 |

What changes no attribute is not noticed: a switch between day and night in CSS alone, and a media
query when the window gets narrower (limit L51).

In a test build `looks` in the probe counts the looks and how long they took (TESTING.md, section
5). What they cost on real pages: STATUS.md, "Cost".
