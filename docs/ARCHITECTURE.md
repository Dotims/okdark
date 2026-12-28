# Architecture

Status of each part is marked **verified** (ran in the spike) or **designed** (reasoned, not run).

## 1. The idea in five sentences

The page keeps its own style sheets untouched. For each of them we build a mirror sheet with the
same selectors and at-rules, holding only the colour declarations, with every colour transformed for
its role. Mirrors are constructed style sheets appended to `adoptedStyleSheets`, so they sit after
all page sheets and win the cascade exactly where the original declaration won. Literal colours are
computed in JavaScript, colours that depend on variables are computed by the browser through
relative colour syntax. Nothing is written into the DOM.

Why the cascade stays correct (**verified** by the 103 checks): for a declaration W that wins for
some element and property, its mirror W' has the same origin, importance, layer and specificity,
and comes later in order. No other mirror can beat W', because its original would have beaten W.
This holds only if **every** declaration of a tracked property is mirrored, changed or not.

## 2. Parts

```
+------------------------- one tab, one frame -------------------------------+
|  page world (MAIN)                 |  extension world (ISOLATED)           |
|                                    |                                       |
|  hook script (2 KB)                |  engine content script (30 KB)        |
|   wraps insertRule, deleteRule,    |   gate: read settings and verdicts    |
|   replace, replaceSync,            |   curtain sheet                       |
|   attachShadow, disabled setter,   |   roots manager (document + shadow)   |
|   adoptedStyleSheets setter        |   sheet manager (page sheet -> mirror)|
|        |                           |   walker: CSSOM -> template           |
|        | DOM events, no payload    |   renderer: template + params -> CSS  |
|        +-------------------------->|   inline styles and attributes        |
|                                    |   native dark detector, audit         |
+------------------------------------+-------------------+-------------------+
                                                         | messages
                                     +-------------------v-------------------+
                                     | service worker                        |
                                     |  registers the two content scripts    |
                                     |  injects them into open tabs          |
                                     |  fetches cross-origin CSS text        |
                                     |  cache (IndexedDB), keyed by origin   |
                                     |  stores native dark verdicts          |
                                     |  commands, badge, settings migration  |
                                     +-------------------+-------------------+
                                                         |
                                     +-------------------v-------------------+
                                     | popup and options page (React)        |
                                     +---------------------------------------+
```

| Part           | World                  | Runs                                             | Job                                                                           |
| -------------- | ---------------------- | ------------------------------------------------ | ----------------------------------------------------------------------------- |
| hook script    | MAIN                   | `document_start`, all frames                     | tell the engine about style changes that no observer can see                  |
| engine         | ISOLATED               | `document_start`, all frames                     | everything that touches the page                                              |
| service worker | extension              | on demand                                        | privileged work: registration and injection, fetch, cache, verdicts, commands |
| popup, options | extension              | when open                                        | settings UI                                                                   |
| core library   | none (pure TypeScript) | bundled into the engine, also runs in Node tests | colour maths, value rewriter, declaration rules, template renderer            |

The core library has no DOM and no `chrome` API calls. That keeps it unit testable and keeps the
Firefox port small.

## 3. Directory layout (target)

```
entrypoints/
  background.ts            service worker
  engine.content.ts        engine, isolated world, registered at runtime
  hook.content.ts          hook, MAIN world, registered at runtime
  popup/                   index.html, main.tsx, App.tsx
  options/                 index.html, main.tsx, App.tsx
src/
  core/                    pure, no DOM
    color/                 parse.ts, oklch.ts, roles.ts, named.ts, css-form.ts
    rewrite/               tokens.ts, value.ts, declarations.ts, shorthands.ts, companions.ts,
                           lines.ts, svg-data.ts
    template/              types.ts, render.ts
    settings/              schema.ts, defaults.ts, migrate.ts, site-match.ts
  engine/                  DOM bound
    gate.ts  curtain.ts  roots.ts  sheets.ts  walker.ts  source-index.ts  surface-index.ts
    inline.ts  attributes.ts  one-shot.ts  native-dark.ts  audit.ts  invert.ts  messages.ts
  background/              registration.ts, fetch-css.ts, cache-db.ts, verdicts.ts, commands.ts
  ui/                      shared React pieces
tests/
  unit/                    vitest, Node
  browser/                 vitest browser mode or Playwright component pages (colour equality, walker)
  e2e/                     Playwright with the built extension
  fixtures/                static pages, one folder per fixture
harness/                   scoring, report, baselines, bench
docs/  research/
```

WXT conventions (entrypoint names, output paths) changed between versions. Read the current WXT
docs before creating these files (see M0).

## 4. Manifest

Manifest V3, Chrome only in v1.

| Key                      | Value                                      | Why                                                             |
| ------------------------ | ------------------------------------------ | --------------------------------------------------------------- |
| `permissions`            | `storage`, `unlimitedStorage`, `scripting` | settings, cache size, runtime registration                      |
| `host_permissions`       | `<all_urls>`                               | content scripts everywhere, fetching cross-origin CSS text      |
| `commands`               | toggle site, toggle global                 | hotkeys                                                         |
| `minimum_chrome_version` | `140`                                      | we test only on current Chrome. Features needed exist since 131 |
| `action`                 | popup                                      |                                                                 |
| `options_ui`             | options page, `open_in_tab: true`          |                                                                 |
| `incognito`              | `spanning` (default)                       |                                                                 |

No `tabs` permission: with host permissions the popup can read the active tab URL.
No remote code, no analytics, no `web_accessible_resources`.

Content scripts are **not** listed in the manifest. The service worker registers them with
`chrome.scripting.registerContentScripts` (designed, standard API):

```ts
{ id: 'hook',   js: ['<built hook file>'],   world: 'MAIN',     matches, excludeMatches,
  runAt: 'document_start', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true }
{ id: 'engine', js: ['<built engine file>'], world: 'ISOLATED', matches, excludeMatches,
  runAt: 'document_start', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true }
```

`matches` and `excludeMatches` are derived from settings:

- list mode `off-list` (default): `matches: ['<all_urls>']`, `excludeMatches` = one pattern per
  site with mode `off`.
- list mode `on-list`: `matches` = one pattern per site with a mode other than `off`,
  `excludeMatches` = one pattern per site with mode `off` (that matters for a subdomain that is
  off under a host that is on).
- global switch off: both scripts unregistered.

Patterns (designed):

- The pattern of a host H is `*://*.H/*`. Chrome matches H and all its subdomains with that form,
  and so does site matching (section 5).
- One exception. `excludeMatches` always wins over `matches`, so a wide exclusion would switch a
  subdomain off for good. When a rule that is on names a subdomain of an excluded host H, H is
  excluded with the narrow `*://H/*`. Its other subdomains then get the scripts, and the gate
  switches them off.
- So registration can be coarser than the rules (a script starts and the gate stops it), never
  finer (a site that is on and has no script).

Updating (designed): `registerContentScripts` throws on an id that is already registered, and
registrations persist across sessions. So the worker reads
`chrome.scripting.getRegisteredContentScripts()`, then calls `updateContentScripts` for the ids
that exist and `registerContentScripts` for the missing ones (PITFALLS.md P33). A changed
registration only affects later navigations. When a site is switched on, the worker therefore
also injects both scripts into its open tabs (RUNTIME.md, section 4).

So a site that is switched off runs none of our code in its top frame, apart from the exception
above. A subframe of another origin inside such a page still matches, so the engine also checks
the top origin (RUNTIME.md, "Gate").

The order in which the two start does not matter: both run at `document_start`, before any page
script, and the hook only matters once page scripts run.

## 5. Settings

Stored in `chrome.storage.local` under the key `settings`. Read by the engine at the gate, written
by popup, options and service worker. A second key, `verdicts`, is described at the end of this
section.

```ts
type Mode = 'smart' | 'invert' | 'off';

type Params = {
  // COLOR.md, section 3
  A: number;
  K: number;
  M: number;
  BC: number;
  T: number;
  S: number;
  FC: number;
  FU: number;
  B0: number;
  B1: number;
  DC: number;
  BW: number;
};

type Settings = {
  v: 1; // schema version, see migrate.ts
  enabled: boolean; // global switch
  listMode: 'off-list' | 'on-list';
  sites: Record<string, SiteRule>; // key: hostname, lower case, no port, no "www." folding
  preset: 'default' | 'oled' | 'soft' | 'contrast';
  params: Partial<Params>; // overrides on top of the preset
  detectNativeDark: boolean; // default true (M7)
  processImages: boolean; // default true (M8)
  onlyWhenSystemDark: boolean; // default false
};

type SiteRule = {
  mode: Mode; // default 'smart', see the note on stored rules below
  leaveNative?: boolean; // user said "this site is already dark, leave it"
  forceSmart?: boolean; // user said "detection is wrong, darken anyway"
  params?: Partial<Params>;
};
```

Site matching (`site-match.ts`, pure): exact hostname first, then parent domains
(`a.b.example.com` matches a rule for `b.example.com` or `example.com`). A rule for `example.com`
therefore covers its subdomains. The Dark Reader import maps its patterns to hostnames (M5).

Stored rules: in list mode `off-list` every host is `smart` by default, so a rule that only says
`{ mode: 'smart' }` carries nothing and is removed. In list mode `on-list` that same rule is what
puts a host on the list, so it is kept.

`chrome.storage.sync` is not used in v1: one item is limited to 8 KB, the site list can exceed it.

The stored verdicts of native dark detection (RUNTIME.md, section 10) are a separate key of
`chrome.storage.local`, `verdicts`, so that the gate gets them in the same read as `settings`:

```ts
// key: hostname of the top frame
type Verdicts = Record<string, { v: 'dark' | 'light'; at: number }>;
```

At most 500 hosts, the oldest `at` is dropped first. Only the service worker writes this key
(`verdict.put`, section 7).

## 6. Cache (M6, designed)

Templates are cached so that a repeat visit does no CSSOM walk.

- The cache lives in IndexedDB of the extension origin. Only the service worker reads and writes it.
- A record is keyed by the **origin of the frame that asked**, taken from `sender.origin`, never
  from the message body. A page can therefore never read or write another origin's record, even if
  its renderer is compromised (section 8).
- The engine asks for its record at document start, in parallel with reading `settings`.

Record shape and validation: RUNTIME.md, "Cache".

## 7. Messages

All messages are objects with a `t` field. Types live in `src/engine/messages.ts`.

| From               | To                 | `t`           | Payload                               | Reply                                                                                                      |
| ------------------ | ------------------ | ------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| engine             | worker             | `cache.get`   | none                                  | record of `sender.origin` or `null`                                                                        |
| engine             | worker             | `cache.put`   | `{ sheets }`                          | none                                                                                                       |
| engine (top frame) | worker             | `verdict.put` | `{ v }`                               | none (worker keys it by the hostname of `sender.origin`)                                                   |
| engine             | worker             | `css.fetch`   | `{ url }`                             | `{ ok, text, finalUrl }` or `{ ok: false, reason }`                                                        |
| engine             | worker             | `status`      | `{ coverage, mode, verdict, counts }` | none (worker keeps it per tab for the badge)                                                               |
| popup              | engine (top frame) | `status.get`  | none                                  | same status object                                                                                         |
| popup              | worker             | `site.set`    | `{ host, rule }`                      | none (worker writes settings, updates registration, and injects into open tabs when a site is switched on) |

Settings reach the engine through `chrome.storage.onChanged`, so a toggle applies to open tabs
without a reload. A tab whose site was off when it loaded has no engine in it: there the worker
injects the scripts (RUNTIME.md, section 4).

Popup target tab: the popup works on the active tab of the last focused window. When its URL
carries `?tab=<id>` it works on that tab instead. Tests use this, because they open the popup as
a normal tab (headless Chrome has no popup to click).

Hook to engine: DOM events dispatched in the page world, with no payload:

| Event          | Target                                                                                                                                                                 | Meaning                                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `okdark:sheet` | the owner node of the sheet when it has one (`bubbles`, `composed`), otherwise `document`. For an assignment of `adoptedStyleSheets`: the document, or the shadow host | a `CSSStyleSheet` was changed at top level through CSSOM, its `disabled` was set, or `adoptedStyleSheets` was assigned |
| `okdark:group` | the owner node of the rule's sheet when it has one (`bubbles`, `composed`), otherwise `document`                                                                       | a rule was inserted into or deleted from a grouping rule                                                               |
| `okdark:root`  | the host element, `bubbles` and `composed`                                                                                                                             | `attachShadow` was called on it                                                                                        |

They are hints. The page can fire them too, which only costs us a re-check. The table must stay
equal to the one in RUNTIME.md, section 9.

## 8. Trust and privacy

- The page's own script cannot reach the isolated world or any `chrome` API.
- The engine runs inside the page's renderer process. If that process is compromised, the attacker
  controls the engine. So the service worker treats every message as untrusted:
  - `cache.*` uses `sender.origin` as the key and ignores any origin in the payload.
  - `css.fetch` accepts only `http:` and `https:` URLs, sends no credentials
    (`credentials: 'omit'`), follows redirects, returns the body only if the response
    `content-type` starts with `text/css`, and caps the size at 5 MB. A URL whose host is a private
    address (`localhost`, `127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`,
    `fc00::/7`, `*.local`) is fetched only if `sender.origin` has the same host.
  - `site.set` is accepted only from extension pages: `sender.id === chrome.runtime.id` and
    `sender.origin === 'chrome-extension://' + chrome.runtime.id`. A content script can never send
    with the extension origin. (`sender.tab` says nothing here: the options page and a popup
    opened in a tab both have a tab.)
  - `verdict.put` uses `sender.origin` like `cache.*`: the hostname of that origin is the key, and
    `v` must be `dark` or `light`.
- `settings` is readable and writable by the engine (Chrome gives content scripts access to
  `chrome.storage.local`). A compromised renderer could change settings. That is a nuisance, not a
  data leak, and it is the price of keeping the service worker off the page-start path.
- Our adopted sheets are visible to page script through `document.adoptedStyleSheets` (verified).
  A site can detect the extension. Nothing user specific is ever put into a sheet.
- Network: the requests the extension makes are for style sheets the page already uses.
  Cross-origin ones are fetched by the service worker without credentials. A same-origin sheet is
  fetched once more from inside the page (`cache: 'force-cache'`, same-origin credentials, exactly
  what the page itself may fetch) when it has lost shorthands (RUNTIME.md, "Late fix-up"). From M8
  also the page's own images. Nothing else leaves the machine.

## 9. Browser support

Chrome (and Chromium based browsers) on desktop. Needs: `adoptedStyleSheets` (assignable array),
relative colour syntax with `calc()` in channels, `@property`, `CSSNestedDeclarations`,
`chrome.dom.openOrClosedShadowRoot`, `matchOriginAsFallback`.

Firefox is a later port (DECISIONS.md, "Later"): the core library is shared, the engine needs a
different way to attach sheets from a content script and to reach closed shadow roots.
