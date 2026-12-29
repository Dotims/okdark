# Architecture

What has no mark is built. **verified** marks a fact that was proven, in the spike
(`research/README.md`) or by the test that is named. **designed** marks what is not built yet.

## 1. The idea in five sentences

The page keeps its own style sheets untouched. For each of them we build a mirror sheet with the
same selectors and at-rules, holding only the colour declarations, with every colour transformed for
its role. Mirrors are constructed style sheets appended to `adoptedStyleSheets`, so they sit after
all page sheets and win the cascade exactly where the original declaration won. Literal colours are
computed in JavaScript, colours that depend on variables are computed by the browser through
relative colour syntax. Nothing is written into the DOM.

Why the cascade stays correct (**verified** by the 118 checks of
`tests/browser/mechanisms.spec.ts`): for a declaration W that wins for some element and property,
its mirror W' has the same origin, importance, layer and specificity, and comes later in order. No
other mirror can beat W', because its original would have beaten W. This holds only if **every**
declaration of a tracked property is mirrored, changed or not.

## 2. Parts

```
+------------------------- one tab, one frame -------------------------------+
|  page world (MAIN)                 |  extension world (ISOLATED)           |
|                                    |                                       |
|  hook script (2 KB)                |  engine script                        |
|   wraps insertRule, deleteRule,    |   gate: read settings and verdicts    |
|   replace, replaceSync,            |   curtain sheet                       |
|   attachShadow, disabled setter,   |   roots manager (document + shadow)   |
|   adoptedStyleSheets get and set   |   sheet manager (page sheet -> mirror)|
|        |                           |   walker: CSSOM -> template           |
|        | DOM events, no payload    |   renderer: template + params -> CSS  |
|        +-------------------------->|   inline styles and attributes        |
|                                    |   output gate: all page text checked  |
|                                    |   native dark detector                |
|                                    |   pictures: finds them, shows new ones|
|                                    |   kept parts: what is on dark grounds |
|                                    |   cache: templates of the last visit  |
|                                    |  audit script, only on request        |
+------------------------------------+-------------------+-------------------+
                                                         | messages
                                     +-------------------v-------------------+
                                     | service worker                        |
                                     |  registers hook and engine            |
                                     |  injects them into open tabs          |
                                     |  fetches cross-origin CSS text        |
                                     |  looks at pictures, recolours them    |
                                     |  cache (IndexedDB), keyed by origin   |
                                     |  stores native dark verdicts          |
                                     |  commands, badge, icon, settings      |
                                     +-------------------+-------------------+
                                                         |
                                     +-------------------v-------------------+
                                     | popup and options page (React)        |
                                     +---------------------------------------+
```

| Part           | World                  | Runs                                                                                        | Job                                                                                                                                         |
| -------------- | ---------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| hook script    | MAIN                   | `document_start`, all frames                                                                | tell the engine about style changes that no observer can see                                                                                |
| engine         | ISOLATED               | `document_start`, all frames                                                                | everything that touches the page                                                                                                            |
| audit script   | ISOLATED               | when the user asks for "Check this page"                                                    | measures how well the text in view can be read, with okdark and without                                                                     |
| service worker | extension              | on demand                                                                                   | privileged work: registration and injection, fetch, cache, verdicts, commands, badge and icon. And the work with the pixels of pictures     |
| popup, options | extension              | when open                                                                                   | settings UI                                                                                                                                 |
| core library   | none (pure TypeScript) | bundled into the engine and, for pictures, into the service worker. Also runs in Node tests | colour maths, value rewriter, declaration rules, template renderer, the pure part of the output gate, what a picture is and its new colours |

The core library has no DOM and no `chrome` API calls. That keeps it unit testable and keeps the
Firefox port small. Where it needs the browser it takes a function as a parameter: the judge of
the output gate and `CSS.supports` come from the engine (REWRITE-RULES.md R55).

## 3. Directory layout

Every single file of `src/` and `entrypoints/` is in the map of [README.md](README.md). By folder:

```
entrypoints/     what WXT builds: worker, engine, hook, audit script, popup/, options/
src/
  core/          pure: color/, rewrite/, template/, images/, settings/, hash.ts
  engine/        in the page, in a world of its own
  hook/          in the world of the page
  background/    the service worker
  ui/            what popup and options page know and do, dimmer/ with the look of both
public/          icon/ and icon-off/, font/ with the font of both pages and its licence
tests/           unit/ (Node), browser/ and gate/ (Playwright pages), e2e/ (the built extension),
                 fixtures/ (test pages)
harness/         scoring, report, baseline, real sites, tuning, size, bench/, package check, live copy,
                 toolbar icons
docs/  research/
```

Who may use what:

- `src/core` uses nothing outside of itself, no DOM and no `chrome` (product rule 5). ESLint checks
  it (`eslint.config.js`).
- `src/engine` uses only `src/core`. `src/background` and `src/ui` use `src/core` and, of the
  engine, only `src/engine/messages.ts`, which holds the types of all messages. `src/hook` uses
  nothing.
- `src/ui/api.ts` is the only file of the two pages that calls the browser.
- What the two pages know and do is in the files of `src/ui` (`popup.ts`, `site-list.ts`,
  `settings-notice.ts`), how they look is in `src/ui/dimmer/`, and nothing in the first knows the
  second (DECISIONS.md, D64 and D70).

The word "gate" has two meanings. The start-up gate reads settings and verdicts
(`src/engine/start.ts`, RUNTIME.md section 4). The output gate is `sure()` and the writers that
check page text (`src/core/rewrite/gate.ts`, REWRITE-RULES.md section 17). Its judge, the part that
asks the browser's parser, is `src/engine/judge.ts`.

`engine.ts`, `hook.ts` and `audit.ts` are "unlisted scripts" of WXT: they are built to `engine.js`,
`hook.js` and `audit.js`, and nothing about them is written into the manifest. The code of an
entrypoint has to stand inside the function that it defines, because WXT also loads the file in
Node.

## 4. Manifest

Manifest V3, Chrome only in v1.

| Key                      | Value                                                          | Why                                                                                                  |
| ------------------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `permissions`            | `storage`, `scripting`, `declarativeContent`                   | settings. Runtime registration. The icon of a site that is off                                       |
| `host_permissions`       | `<all_urls>`                                                   | content scripts everywhere, fetching cross-origin CSS text and pictures                              |
| `commands`               | `toggle-site` (`Alt+Shift+A`), `toggle-global` (`Alt+Shift+D`) | hotkeys. They are suggestions: STATUS.md, open question 5                                            |
| `minimum_chrome_version` | `140`                                                          | we test only on current Chrome. What the mirrors need exists since 137: `if()`, REWRITE-RULES.md R68 |
| `action`                 | popup                                                          |                                                                                                      |
| `options_ui`             | options page, `open_in_tab: true`                              |                                                                                                      |
| `incognito`              | `spanning` (default)                                           |                                                                                                      |

No `tabs` permission: with host permissions the popup can read the active tab URL. Pictures (M8)
needed no new permission. No remote code, no analytics, no `web_accessible_resources`.

Content scripts are **not** listed in the manifest. The service worker registers them with
`chrome.scripting.registerContentScripts` (`src/background/registration.ts`,
`tests/e2e/worker.spec.ts`):

```ts
{ id: 'hook',   js: ['hook.js'],   world: 'MAIN',     matches, excludeMatches,
  runAt: 'document_start', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true }
{ id: 'engine', js: ['engine.js'], world: 'ISOLATED', matches, excludeMatches,
  runAt: 'document_start', allFrames: true, matchOriginAsFallback: true, persistAcrossSessions: true }
```

`matches` and `excludeMatches` are derived from settings:

- list mode `off-list` (default): `matches: ['<all_urls>']`, `excludeMatches` = one pattern per
  site with mode `off`.
- list mode `on-list`: `matches` = one pattern per site with a mode other than `off`,
  `excludeMatches` = one pattern per site with mode `off` (that matters for a subdomain that is
  off under a host that is on).
- global switch off: both scripts unregistered.

Patterns (`src/core/settings/patterns.ts`):

- The pattern of a host H is `*://*.H/*`. Chrome matches H and all its subdomains with that form,
  and so does site matching (section 5). An IPv6 address has no subdomains and gets `*://H/*`.
- One exception. `excludeMatches` always wins over `matches`, so a wide exclusion would switch a
  subdomain off for good. When a rule that is on names a subdomain of an excluded host H, H is
  excluded with the narrow `*://H/*`. Its other subdomains then get the scripts, and the gate
  switches them off.
- So registration can be coarser than the rules (a script starts and the gate stops it), never
  finer (a site that is on and has no script).
- If Chrome refuses the patterns, the scripts are registered for `<all_urls>` and the gate decides
  alone.

Updating: `registerContentScripts` throws on an id that is already registered, and registrations
persist across sessions. So the worker reads `chrome.scripting.getRegisteredContentScripts()`, then
calls `updateContentScripts` for the ids that exist and differ, and `registerContentScripts` for the
missing ones (PITFALLS.md P33). An update always names every field (P69). A changed registration
only affects later navigations. When a site is switched on, the worker therefore also injects both
scripts into its open tabs (RUNTIME.md, section 4).

So a site that is switched off runs none of our code in its top frame, apart from the exception
above. A subframe of another origin inside such a page still matches, so the engine also checks
the top origin (RUNTIME.md, "Gate"). A frame of a site that is off inside a page that is on matches
nothing, so the worker injects both scripts into it when the engine around it asks (`frames.start`,
RUNTIME.md, section 13).

The toolbar icon shows where okdark is off. The worker gives Chrome the site list as rules of
`chrome.declarativeContent` (`src/background/icon.ts`), and Chrome switches the icon by itself,
without waking the worker.

The order in which the two start does not matter: both run at `document_start`, before any page
script, and the hook only matters once page scripts run.

## 5. Settings

Stored in `chrome.storage.local` under the key `settings`. Read by the engine at the gate, written
by popup, options and service worker. Two more keys, `verdicts` and `chromeFlag`, are described at
the end of this section. The gate reads all three with one call.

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
  B2: number;
  B3: number;
};

type Settings = {
  v: 1; // schema version, see migrate.ts
  enabled: boolean; // global switch
  listMode: 'off-list' | 'on-list';
  sites: Record<string, SiteRule>; // key: hostname, lower case, no port, no "www." folding
  preset: 'default' | 'oled' | 'soft' | 'contrast';
  params: Partial<Params>; // overrides on top of the preset
  detectNativeDark: boolean; // default true (M7)
  processImages: boolean; // default true: pictures are looked at (RUNTIME.md, section 15)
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
`{ mode: 'smart' }` carries nothing and is removed, unless a rule of a parent domain covers the
host: there it sets the host apart. In list mode `on-list` that same rule is what puts a host on the
list, so it is kept.

Every reader takes the stored object through `migrate()` (`migrate.ts`), except the gate.
`migrate()` drops unknown fields, pulls numbers into their range (`PARAM_RANGES`) and gives a field
that makes no sense its default. The gate only fills in defaults, and of the parameters it takes
nothing but numbers, pulled into the same range (`paramsFor()` in `decide.ts`), because they go into
every mirror. The worker writes the repaired object back after an install and at every start of the
browser. Popup, options page and worker write the whole object, so the last write wins. Inside the
worker writes run one after another (`serial.ts`).

The shortcut for a site switches it off, or back to the mode it had. The worker keeps that mode in
`chrome.storage.session` until the browser is closed. The answers for pictures lie in the same
store, under keys that begin with `image ` (RUNTIME.md, section 15). It is held in memory, never
written to the disk.

`chrome.storage.sync` is not used in v1: one item is limited to 8 KB, the site list can exceed it.

The stored verdicts of native dark detection (RUNTIME.md, section 10) are a separate key of
`chrome.storage.local`, `verdicts`, so that the gate gets them in the same read as `settings`:

```ts
// key: hostname of the top frame
type Verdicts = Record<string, { v: 'dark' | 'light'; at: number }>;
```

At most 500 hosts, the oldest `at` is dropped first. Only the service worker writes this key
(`verdict.put`, section 7). A first `light` is not stored: a missing entry means the same.

`chromeFlag` is `true` while Chrome's own dark mode for web contents is on (RUNTIME.md, section 2).
The engine of the top frame finds it out and writes the key when it has changed, and the engines of
the frames inside read it. It is the only key that the engine writes.

## 6. Cache

What the engine has written for a sheet, its template, is kept for the next visit, so that a repeat
visit walks only what is new. What is kept, how it is found again and how it is compared is in
RUNTIME.md, section 12. Here: where it lies and who may touch it (`src/background/cache-db.ts`).

- The cache lives in IndexedDB of the extension origin. Only the service worker reads and writes it.
- A record is keyed by the **origin of the frame that asked**, taken from `sender.origin`, never
  from the message body. A page can therefore never read or write another origin's record, even if
  its renderer is compromised (section 8).
- A document asks once, in smart mode, and gets the whole record of its origin in one answer. The
  templates in it are packed (DECISIONS.md, D57).
- A record is valid for one build and one major version of the browser. Its templates were let
  through by the output gate, and for some texts the judge was the parser of the browser that
  built the record (section 8). An install and an update empty the store.
- Every sheet entry of a record has its own last use, which the worker sets. `cache.put` names the
  kept entries that the page has used (`used`).
- Limits, in characters of key, print and packed template: 2 MB for one origin, 64 MB for the whole
  store. An origin over its limit loses its oldest entries first. A store over its limit loses whole
  origins, the oldest first. The worker keeps the size of each entry next to the record, so it reads
  no template to count.
- It is ordinary storage of the extension. Chrome can refuse a write, and can empty the store when
  space gets short. Then the pages are walked again (DECISIONS.md, D73).
- Nothing of an incognito tab is stored. Its engine does not ask, and the worker would tell it
  nothing.

## 7. Messages

All messages are objects with a `t` field. Types live in `src/engine/messages.ts`.

| From               | To                 | `t`            | Payload                                                                                                                                                                        | Reply                                                                                                                                                  |
| ------------------ | ------------------ | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| engine             | worker             | `cache.get`    | none                                                                                                                                                                           | record of `sender.origin` or `null`                                                                                                                    |
| engine             | worker             | `cache.put`    | `{ sheets, used }`. `sheets`: new or changed entries `{ fp, tpl }` by their key, one in a message. `used`: keys of kept entries that the page has used                         | none                                                                                                                                                   |
| engine (top frame) | worker             | `verdict.put`  | `{ v }`                                                                                                                                                                        | none (worker keys it by the hostname of `sender.origin`)                                                                                               |
| engine             | worker             | `frames.start` | none                                                                                                                                                                           | none. The worker starts both scripts in the frames of `sender.tab` that have no engine (RUNTIME.md section 13)                                         |
| engine             | worker             | `css.fetch`    | `{ url }`                                                                                                                                                                      | `{ ok, text, finalUrl }` or `{ ok: false, reason }`                                                                                                    |
| engine             | worker             | `image.get`    | `{ url, logo, ground, params }`. `params`: the colour parameters of the page                                                                                                   | what to show instead: `same`, `png`, `svg`, `own`, `ask` or `source` (RUNTIME.md section 15)                                                           |
| engine             | worker             | `image.make`   | `{ url, logo, ground, params, open, data, svg }`. `data` is the file in base64. For an SVG it is a small drawing of it, and `svg` its text. `open`: the page may read the file | `same`, `png`, `svg` or `own`                                                                                                                          |
| engine (top frame) | worker             | `status`       | `{ status }` (`Status`, RUNTIME.md section 8)                                                                                                                                  | none (worker keeps it per tab and sets the mark on the icon, an open popup hears it too)                                                               |
| popup              | engine (top frame) | `status.get`   | none                                                                                                                                                                           | same status object                                                                                                                                     |
| popup              | worker             | `site.set`     | `{ host, rule }`, `rule: null` removes it                                                                                                                                      | none, sent when the settings are written and the registration is up to date. The storage event then injects into open tabs when a site was switched on |
| options page       | worker             | `data.clear`   | none                                                                                                                                                                           | `true` when the cache (section 6) and `verdicts` (section 5) are empty. The settings stay                                                              |

Settings reach the engine through `chrome.storage.onChanged`, so a toggle applies to open tabs
without a reload. A tab whose site was off when it loaded has no engine in it: there the worker
injects the scripts (RUNTIME.md, section 4).

"Check this page": the popup starts `audit.js` in the top frame with
`chrome.scripting.executeScript`. What the script returns is the reply:
`{ samples, below3, worse }`. It is offered in smart mode only.

Popup target tab: the popup works on the active tab of the last focused window. When its URL
carries `?tab=<id>` it works on that tab instead. Tests use this, because they open the popup as
a normal tab (headless Chrome has no popup to click).

Hook to engine: DOM events dispatched in the page world, with no payload:

| Event                         | Target                                                                                                                        | Meaning                                                                                                                        |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| `okdark:sheet`                | the owner node of the sheet when it has one, otherwise `document`. For `adoptedStyleSheets`: the document, or the shadow host | a `CSSStyleSheet` was changed at top level through CSSOM, its `disabled` was set, or `adoptedStyleSheets` was read or assigned |
| `okdark:group`                | the owner node of the rule's sheet when it has one, otherwise `document`                                                      | a rule was inserted into or deleted from a grouping rule or a style rule                                                       |
| `okdark:root`                 | the host element                                                                                                              | `attachShadow` was called on it                                                                                                |
| `okdark:load`, `okdark:error` | `document`                                                                                                                    | the answer to `okdark:style` with an address: the page may show such a picture, or not                                         |

All of them bubble and are composed. A burst of calls is one event per target and kind. They are
hints. The page can fire them too, which only costs us a re-check, or the page a wrong choice of the
address under which its own pictures are shown. The table must stay equal to the one in RUNTIME.md,
section 9.

Engine to hook: one event, `okdark:style` on `document`, before every question for a computed style.
Its `detail` is empty or the address of a picture of 1 pixel (RUNTIME.md, section 9).

## 8. Trust and privacy

[STORE.md](STORE.md) says the same in plain words for the store and its privacy policy. A change
here changes it too.

- The page's own script cannot reach the isolated world or any `chrome` API.
- The engine runs inside the page's renderer process. If that process is compromised, the attacker
  controls the engine. So the service worker treats every message as untrusted:
  - A message counts only when `sender.id` is the extension's own. `answer()` in
    `src/background/messages.ts` checks every field, and gives no answer to anything else.
  - `cache.*` uses `sender.origin` as the key and ignores any origin in the payload. A template that
    comes from the cache is not judged again by the output gate. Only an engine in a document of the
    same origin can have stored it, so a compromised renderer can spoil the record of its own origin
    and no other.
  - A file for a document (`css.fetch`, `image.get`) goes through `fetchFile()` in
    `src/background/fetch-file.ts`. It accepts only `http:` and `https:` URLs without a user name or
    a password. It sends no credentials (`credentials: 'omit'`) and no referrer, and stops after 30
    s. The body is read only if the response `content-type` is `text/css` (at most 5 MB) or, for a
    picture, `image/*` (at most 2 MB).
    - **Private hosts.** A URL whose host is private is fetched only if `sender.origin` has the same
      host. Private are: names without a dot, names that end in `localhost`, `local`, `internal`,
      `intranet`, `private`, `corp`, `home`, `lan` or `home.arpa`; `0.0.0.0/8`, `10.0.0.0/8`,
      `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`; `::`,
      `::1`, `fc00::/7`, `fe80::/9`; and an IPv6 address that carries one of those IPv4 addresses
      (`::a.b.c.d`, `::ffff:a.b.c.d`, `64:ff9b::/96`) or a NAT64 prefix of a network
      (`64:ff9b:...`). An address that cannot be read counts as private.
    - **Redirects.** The worker follows none (`redirect: 'manual'`): the checks say nothing about
      where one leads, and a look at the final URL comes after the request was made (DECISIONS.md,
      D33). It answers `redirect`. The engine then asks once itself, from inside the page and
      without credentials. There CORS decides what may be read, as for any script of the page. For a
      picture it does not ask again.
    - A document on `https:`, or one without an origin of its own, gets nothing over `http:`. The
      browser blocks that sheet, so the page does not use it.
    - For an incognito tab the HTTP cache is not used: the worker runs in the normal profile.
    - The engine asks only for style sheets and pictures that its own document names, and of those
      only for files of the page's own site and of origins from which the browser has loaded
      something for this document. What the policy of the page or a blocker has stopped is not asked
      for (RUNTIME.md, section 6, limit L35). It uses a fetched text only for a sheet that the
      browser itself has loaded: there is no mirror before the link has its sheet.
  - `image.make` carries bytes that the page has sent. They are decoded by the browser
    (`createImageBitmap`) and nothing else is done with them. The colour parameters of both messages
    go through `toParams()`: only numbers with a known name, each pulled into its range, and the
    defaults for the rest. An address of more than 8192 characters and a file of more than 4 194 304
    characters in base64 get no answer. A small file can hold a picture that needs gigabytes when it
    is decoded, so its size is read first (`src/core/images/size.ts`). More than 24 million pixels,
    a size that is not found and a file that is not in order are not decoded, and at most 3 pictures
    are decoded at the same time, over all tabs. What is left: an AVIF file whose frame is larger
    than it says. What the worker keeps for a picture is kept under `sender.origin`, so a page can
    spoil its own answers and no others.
  - `site.set` and `data.clear` are accepted only from extension pages:
    `sender.id === chrome.runtime.id` and
    `sender.origin === 'chrome-extension://' + chrome.runtime.id`. A content script can never send
    with the extension origin. (`sender.tab` says nothing here: the options page and a popup opened
    in a tab both have a tab.)
  - `verdict.put` uses `sender.origin` like `cache.*`: the hostname of that origin is the key, and
    `v` must be `dark` or `light`. It counts only from the top frame of a tab, and so does `status`,
    which is copied field by field and kept only below 2000 characters.
  - `frames.start` names no tab and no frame: the tab is that of the sender. A compromised renderer
    can only get our own 2 scripts started in frames of its own tab that have none yet.
- `settings` and the 2 keys next to it are readable and writable by the engine (Chrome gives content
  scripts access to `chrome.storage.local`). A compromised renderer could change them, so okdark
  could be switched off or look wrong on every page. That is a nuisance, not a data leak, and it is
  the price of keeping the service worker off the page-start path. No text from there gets into a
  mirror: of the parameters the gate takes only numbers in their range (section 5,
  `tests/unit/settings/decide.test.ts`).
- **Page text in our sheets.** Every sheet we adopt covers a whole document or shadow root. If page
  text could end a string or a block inside it, that text would become rules of ours: CSS injection.
  The author of a style sheet gains nothing by it, but the author of one attribute or one string
  does: a mail shown in a webmail, a post with a sanitised `style` attribute, a CSS value that
  passed a filter. So page text is never pasted into a sheet, and every block and every declaration
  is checked at the moment it is written (REWRITE-RULES.md, section 17). The engine decides alone
  only where every way of reading a text agrees (`sure()`). For the rest the browser's own parser is
  the judge: the text is put between 2 marks with a random name into a scratch sheet that is adopted
  nowhere, and what the parser made of it is read back (`judge()`). There is no hand-written model
  of the CSS tokenizer to trust. **Verified**, first in the reference engine and now in this one:
  118 checks (`tests/browser/mechanisms.spec.ts`, T46 to T56 are the hostile ones), a fuzz test of
  this check against the parser (`pnpm test:gate`: 750 000 texts, 0 broke a sheet), 15 mutants of it
  that are all caught, and a fuzz test of the whole engine (`tests/browser/hostile.spec.ts`: 8000
  cases, 0 failed. 24 000 in the spike).
- **Where the output gate lives.** The gate, the judge, the scratch sheet and the random name live
  only in the engine, so only in the isolated world. `src/core/rewrite/gate.ts` is the pure part and
  takes the judge as a parameter. `src/engine/judge.ts` is the part that asks the parser. The MAIN
  world hook script (DECISIONS.md D12) holds none of them, and its events carry no payload. Why: in
  the page's own world a script could replace `CSSStyleSheet.prototype.replaceSync`,
  `String.prototype.startsWith` or `crypto.getRandomValues`, and so steer the judge or read the
  name. **Verified** (Chrome for Testing 161): the judge works in an isolated world, which is where
  a content script runs. The engine was evaluated in a world made with CDP
  `Page.createIsolatedWorld` on the check page. The scratch sheet and `crypto.getRandomValues` work
  there, the check page ends with the same stats as in the main world (`unclosed` 4, `asked` 4), and
  the page's main world cannot see the gate or the random name. The engine also walks a real page
  there: tailwindcss.com, 2 sheets, 1360 KB of mirror in both worlds
  (`research/spike/bench-world.mjs`). The spike checks themselves run the engine in the main world
  of test pages that have no script of their own.
- Our adopted sheets are visible to page script through `document.adoptedStyleSheets` (verified). A
  site can detect the extension. Nothing user specific is ever put into a sheet. The cost in plain
  words: a mirror shows page script the selectors and the colour declarations of a cross-origin
  sheet, which `cssRules` of the original hides. What can be shown is limited by the `css.fetch`
  rules above: `text/css` only, fetched without credentials, never a private host for a page on
  another host. Accepted. A new picture can be read in the same way, through its address in our
  sheet. So the page gets one only for a file that it may read itself: its own, or one that is open
  to everybody (`access-control-allow-origin: *`). About any other picture it learns if it can be
  turned or dimmed, and how light a light photo is: 1 or 2 bits and one number about a file that the
  worker has fetched by the same rules (REWRITE-RULES.md, R69; `tests/e2e/images.spec.ts`, "the page
  gets no copy of a file that it may not read"). The text of an SVG file of another host goes to the
  engine, because only a document can draw it, and stays in the isolated world.
- Network: the requests that the extension makes are for style sheets and pictures that the page
  already uses. Nothing else leaves the machine.
  - The service worker fetches the ones of other origins, without credentials: a style sheet once
    per document, a picture once per browser session. When a style sheet answers with a redirect,
    the engine asks for it once from inside the page, also without credentials.
  - A same-origin sheet is fetched once more from inside the page (`cache: 'force-cache'`,
    same-origin credentials, exactly what the page itself may fetch) when it has lost shorthands
    (RUNTIME.md, "Late fix-up") or when its rules cannot be read. A picture of the page's own origin
    is read in the same way.
  - When nothing tells whether the browser has loaded a closed sheet, the engine tries it once from
    inside the tab, with the credentials of the page. Nobody can read the answer (`no-cors`). The
    file of a background is loaded in the tab before the worker is asked for it. The HTTP cache
    answers both when the page has the file.

## 9. Browser support

Chrome (and Chromium based browsers) on desktop. Needs: `adoptedStyleSheets` (assignable array),
relative colour syntax with `calc()` in channels, `light-dark()`, `@property`,
`CSSNestedDeclarations`, `chrome.dom.openOrClosedShadowRoot`, `matchOriginAsFallback`,
`scheduler.yield()` and `scheduler.postTask()`, the `navigation` object, `CompressionStream` with
`deflate-raw`, `Uint8Array.fromBase64()` and `toBase64()`. For pictures also `OffscreenCanvas` and
`-webkit-cross-fade()` (all used in Chromium 161).

Firefox is a later port (DECISIONS.md, "Later"): the core library is shared, the engine needs a
different way to attach sheets from a content script and to reach closed shadow roots.
