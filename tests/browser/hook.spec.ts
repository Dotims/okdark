import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// The file that ships: pnpm build writes it.
const HOOK = '.output/chrome-mv3/hook.js';

type Seen = [kind: string, target: string];

// Globals of the page under test: the recorder below, and the elements with these ids.
declare const seen: Seen[];
declare const style: HTMLStyleElement;
declare const link: HTMLLinkElement;
declare const host: HTMLElement;

const HTML = `<!doctype html><title>hook</title>
<style id="style">
  a { color: red }
  @media all { @supports (color: red) { b { color: red } } }
  c { color: red; & d { color: red } }
</style>
<link id="link" rel="stylesheet" href="/link.css">
<link id="foreign" rel="stylesheet" href="https://other.test/foreign.css">
<div id="host"></div>`;

function record() {
  const events: Seen[] = [];
  Object.assign(globalThis, { seen: events });
  for (const kind of ['sheet', 'group', 'root']) {
    document.addEventListener(`okdark:${kind}`, (event) => {
      const [target] = event.composedPath() as Element[];
      events.push([kind, target === (document as Node) ? 'document' : target!.id]);
    });
  }
}

type Options = { hook?: boolean; before?: () => void; policy?: string };
/** Opens the test page. What is in "before" has run when the hook starts. */
async function open(page: Page, { hook = true, before, policy = '' }: Options) {
  await page.route('https://hook.test/', (route) =>
    route.fulfill({
      contentType: 'text/html',
      headers: { 'content-security-policy': policy },
      body: HTML,
    }),
  );
  await page.route('**/*.css', (route) =>
    route.fulfill({ contentType: 'text/css', body: 'a { color: red } b { color: red }' }),
  );
  if (before) await page.addInitScript(before);
  if (hook) await page.addInitScript({ path: HOOK });
  await page.addInitScript(record);
  await page.goto('https://hook.test/');
}

/** Runs an action in the page. Gives the events that come at once, and the ones that come later. */
const eventsOf = (page: Page, action: () => unknown) =>
  page.evaluate(async (source) => {
    seen.length = 0;
    (0, eval)(`(${source})()`);
    const now = seen.splice(0);
    await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
    return { now, later: seen.splice(0) };
  }, String(action));

test.beforeAll(() => {
  const built = fs.statSync(HOOK, { throwIfNoEntry: false })?.mtimeMs ?? 0;
  const isFresh = built > fs.statSync('src/hook/hook.ts').mtimeMs;
  expect(isFresh, 'run "pnpm build" first: these tests load the built hook').toBe(true);
});

test.describe('tells about', () => {
  const rows: [name: string, action: () => unknown, later: Seen[], now?: Seen[]][] = [
    ['insertRule', () => style.sheet!.insertRule('e{}'), [['sheet', 'style']]],
    ['deleteRule', () => style.sheet!.deleteRule(0), [['sheet', 'style']]],
    ['addRule', () => style.sheet!.addRule('e', 'color:red'), [['sheet', 'style']]],
    ['removeRule', () => style.sheet!.removeRule(0), [['sheet', 'style']]],
    ['a linked sheet', () => link.sheet!.insertRule('e{}'), [['sheet', 'link']]],
    ['a constructed sheet', () => new CSSStyleSheet().insertRule('e{}'), [['sheet', 'document']]],
    ['replaceSync', () => new CSSStyleSheet().replaceSync('e{}'), [['sheet', 'document']]],
    ['replace', () => new CSSStyleSheet().replace('e{}'), [['sheet', 'document']]],
    ['disabled of a sheet', () => (style.sheet!.disabled = true), [['sheet', 'style']]],
    ['disabled of <style>', () => (style.disabled = true), [['sheet', 'style']]],
    [
      'a rule in @media',
      () => (style.sheet!.cssRules[1] as CSSMediaRule).insertRule('e{}'),
      [['group', 'style']],
    ],
    [
      'a rule deeper inside',
      () => ((style.sheet!.cssRules[1] as CSSMediaRule).cssRules[0] as CSSMediaRule).deleteRule(0),
      [['group', 'style']],
    ],
    [
      'a rule nested in a style rule',
      () => (style.sheet!.cssRules[2] as CSSStyleRule).insertRule('& e{}'),
      [['group', 'style']],
    ],
    [
      'a rule taken out of a style rule',
      () => (style.sheet!.cssRules[2] as CSSStyleRule).deleteRule(0),
      [['group', 'style']],
    ],
    [
      'a rule in @media of a constructed sheet',
      () => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync('@media all {}');
        (sheet.cssRules[0] as CSSMediaRule).insertRule('e{}');
      },
      [
        ['sheet', 'document'],
        ['group', 'document'],
      ],
    ],
    ['adopted sheets', () => (document.adoptedStyleSheets = []), [['sheet', 'document']]],
    [
      'adopted sheets of a shadow root',
      () => (host.attachShadow({ mode: 'closed' }).adoptedStyleSheets = []),
      [],
      [
        ['root', 'host'],
        ['sheet', 'host'],
      ],
    ],
    ['attachShadow', () => host.attachShadow({ mode: 'open' }), [], [['root', 'host']]],
  ];

  for (const [name, action, later, now = []] of rows) {
    test(name, async ({ page }) => {
      await open(page, {});
      expect(await eventsOf(page, action)).toEqual({ now, later });
    });
  }
});

test('says nothing about calls that failed and properties that are read', async ({ page }) => {
  await open(page, {});
  const quiet = await eventsOf(page, () => {
    const attempt = (call: () => unknown) => {
      try {
        call();
      } catch {
        // Expected.
      }
    };
    attempt(() => style.sheet!.insertRule('nonsense'));
    attempt(() => style.sheet!.deleteRule(99));
    attempt(() => (document.adoptedStyleSheets = [style.sheet!]));
    attempt(() => link.attachShadow({ mode: 'open' }));
    void style.sheet!.replace('e{}').catch(() => {});
    return [style.sheet!.disabled, style.disabled, style.sheet!.cssRules.length];
  });
  expect(quiet).toEqual({ now: [], later: [] });
});

test('needs no hint for "disabled" of a link: it is an attribute', async ({ page }) => {
  await open(page, {});
  expect(await eventsOf(page, () => (link.disabled = true))).toEqual({ now: [], later: [] });
  expect(await page.evaluate(() => link.outerHTML)).toContain('disabled=""');
});

test('sends a plain event without data, after the change is made', async ({ page }) => {
  await open(page, {});
  const events = await page.evaluate(async () => {
    const sheet = new CSSStyleSheet();
    const events: unknown[] = [];
    document.addEventListener('okdark:sheet', (event) => {
      const { constructor, bubbles, composed, cancelable, isTrusted } = event;
      const own = Reflect.ownKeys(event).filter((key) => key !== 'isTrusted');
      const kind = constructor === Event;
      events.push({ kind, bubbles, composed, cancelable, isTrusted, own });
      events.push([...sheet.cssRules].map((rule) => rule.cssText));
    });
    sheet.insertRule('a { color: red; }');
    await 0;
    await sheet.replace('b { color: red; }');
    await 0;
    return events;
  });
  const plain = {
    kind: true,
    bubbles: true,
    composed: true,
    cancelable: false,
    isTrusted: false,
    own: [],
  };
  expect(events).toEqual([plain, ['a { color: red; }'], plain, ['b { color: red; }']]);
});

test('waits for the promise of replace', async ({ page }) => {
  await open(page, {
    // Chrome changes the rules at once, the standard only by the time the promise resolves.
    before: () => {
      const { replace } = CSSStyleSheet.prototype;
      CSSStyleSheet.prototype.replace = async function (text) {
        await new Promise((done) => setTimeout(done));
        return replace.call(this, text);
      };
    },
  });
  const found = await page.evaluate(async () => {
    const found: number[] = [];
    const sheet = new CSSStyleSheet();
    document.addEventListener('okdark:sheet', () => found.push(sheet.cssRules.length));
    await sheet.replace('a{}b{}');
    await 0;
    return found;
  });
  expect(found).toEqual([2]);
});

test('its events leave open and closed shadow roots', async ({ page }) => {
  await open(page, {});
  const paths = await page.evaluate(async () => {
    const paths: Record<string, string[]> = {};
    const nameOf = (target: EventTarget) =>
      target instanceof ShadowRoot
        ? `${target.mode} root`
        : target instanceof Element
          ? target.id || target.localName
          : target === document
            ? 'document'
            : 'window';
    const listen = (where: string, target: EventTarget) =>
      target.addEventListener('okdark:sheet', (event) => {
        paths[where] = event.composedPath().map(nameOf);
      });
    const outer = host.attachShadow({ mode: 'closed' });
    outer.innerHTML = '<div id="inner"></div>';
    const inner = outer.querySelector('#inner')!.attachShadow({ mode: 'open' });
    inner.innerHTML = '<style id="deep">a{}</style>';
    listen('document', document);
    listen('closed root', outer);
    inner.querySelector('style')!.sheet!.insertRule('b{}');
    await 0;
    return paths;
  });
  const outside = ['host', 'body', 'html', 'document', 'window'];
  expect(paths).toEqual({
    document: outside,
    'closed root': ['deep', 'open root', 'inner', 'closed root', ...outside],
  });
});

/** Everything a page can see of the wrapped functions. Runs with and without the hook. */
async function behaviour() {
  const log: unknown[] = [];
  const unhandled: string[] = [];
  addEventListener('unhandledrejection', (event) => {
    event.preventDefault();
    unhandled.push(String(event.reason));
  });
  const run = (name: string, call: () => unknown) => {
    try {
      const result = call();
      log.push([name, typeof result === 'object' ? String(result) : result]);
    } catch (error) {
      const { name: kind, message, constructor } = error as Error;
      log.push([name, 'throws', constructor.name, kind, message]);
    }
  };
  const any = (value: unknown) => value as never;

  const sheet = style.sheet!;
  const made = new CSSStyleSheet();
  const { insertRule, deleteRule } = CSSStyleSheet.prototype;
  run('insertRule', () => sheet.insertRule('e{color:red}', 1));
  run('insertRule without an index', () => sheet.insertRule('e{color:red}'));
  run('insertRule with nonsense', () => sheet.insertRule('nonsense'));
  run('insertRule at a wrong index', () => sheet.insertRule('e{}', 99));
  run('insertRule without a rule', () => (insertRule as () => number).call(sheet));
  run('insertRule converts', () => sheet.insertRule(any({ toString: () => 'f{}' }), any('1')));
  run('insertRule passes an error on', () =>
    sheet.insertRule(
      any({
        toString() {
          throw new RangeError('from the page');
        },
      }),
    ),
  );
  run('insertRule on nothing', () => insertRule.call(any(undefined), 'e{}'));
  run('insertRule on something else', () => insertRule.call(any({}), 'e{}'));
  run('insertRule as a constructor', () => new (insertRule as unknown as new () => object)());
  run('insertRule on a foreign sheet', () =>
    document.querySelector<HTMLLinkElement>('#foreign')!.sheet!.insertRule('e{}'),
  );
  run('insertRule of @import', () => made.insertRule('@import "x.css"'));
  run('deleteRule', () => sheet.deleteRule(0));
  run('deleteRule at a wrong index', () => deleteRule.call(sheet, 99));
  run('addRule', () => sheet.addRule('e', 'color:red', 0));
  run('removeRule', () => sheet.removeRule());
  run('replaceSync', () => made.replaceSync('f{color:red}'));
  run('replaceSync on <style>', () => sheet.replaceSync('f{}'));
  log.push(['replace', (await made.replace('g{color:red}')) === made]);
  log.push(['replace on <style>', await sheet.replace('g{}').catch(String)]);
  const promise = made.replace('h{}');
  run('replace', () => promise);
  run('the promise of replace', () => promise.constructor === Promise);
  // Nobody handles these two.
  void sheet.replace('g{}');
  void made.replace('g{}');

  const [, media, rule] = document.querySelector<HTMLLinkElement>('#style')!.sheet!.cssRules;
  for (const [name, group] of Object.entries({ media, rule })) {
    run(name, () => String(group));
    run(`${name}: insertRule`, () => (group as CSSMediaRule).insertRule('e{}'));
    run(`${name}: insertRule with nonsense`, () => (group as CSSMediaRule).insertRule('}'));
    run(`${name}: deleteRule`, () => (group as CSSMediaRule).deleteRule(0));
    run(`${name}: deleteRule at a wrong index`, () => (group as CSSMediaRule).deleteRule(99));
  }

  run('disabled', () => (sheet.disabled = any('yes')));
  run('disabled', () => [sheet.disabled, style.disabled].join());
  run('disabled of <style>', () => (style.disabled = false));
  run('disabled', () => [sheet.disabled, style.disabled].join());
  run('adopted sheets', () => (document.adoptedStyleSheets = [made]).length);
  run('adopted sheets are one list', () =>
    [
      document.adoptedStyleSheets === document.adoptedStyleSheets,
      document.adoptedStyleSheets[0] === made,
      document.adoptedStyleSheets.push(new CSSStyleSheet()),
      Array.isArray(document.adoptedStyleSheets),
    ].join(),
  );
  run('adopted sheets: a wrong sheet', () => (document.adoptedStyleSheets = [sheet]));
  run('adopted sheets: no list', () => (document.adoptedStyleSheets = any(5)));

  run('attachShadow', () => host.attachShadow({ mode: 'closed' }));
  run('attachShadow: the root stays closed', () => host.shadowRoot);
  run('attachShadow twice', () => host.attachShadow({ mode: 'open' }));
  run('attachShadow without options', () => document.body.attachShadow(any(undefined)));
  run('attachShadow on <link>', () => link.attachShadow({ mode: 'open' }));
  run('attachShadow on nothing', () => Element.prototype.attachShadow.call(any(null), any({})));
  const root = document.createElement('div').attachShadow({ mode: 'open', delegatesFocus: true });
  run('attachShadow detached', () => [String(root), root.mode, root.delegatesFocus].join());

  const wrapped: [{ prototype: object }, string[]][] = [
    [StyleSheet, ['disabled']],
    [HTMLStyleElement, ['disabled']],
    [CSSStyleSheet, ['insertRule', 'deleteRule', 'addRule', 'removeRule']],
    [CSSStyleSheet, ['replace', 'replaceSync']],
    [CSSGroupingRule, ['insertRule', 'deleteRule']],
    [CSSStyleRule, ['insertRule', 'deleteRule']],
    [Document, ['adoptedStyleSheets']],
    [ShadowRoot, ['adoptedStyleSheets']],
    [Element, ['attachShadow']],
  ];
  for (const [{ prototype }, names] of wrapped) {
    log.push([String(prototype), Object.keys(prototype)]);
    for (const name of names) {
      const { value, get, set, ...flags } = Object.getOwnPropertyDescriptor(prototype, name)!;
      for (const f of [value, get, set]) {
        log.push(f && [name, flags, f.name, f.length, typeof f, Object.getOwnPropertyNames(f)]);
      }
      run(`${name} on something else`, () => (get ?? value).call({}));
      if (set) run(`${name}: set on something else`, () => set.call({}, []));
    }
  }

  await new Promise((done) => setTimeout(done, 50));
  log.push(unhandled, document.documentElement.outerHTML);
  log.push([...style.sheet!.cssRules].map((rule) => rule.cssText));
  return log;
}

test('a page sees the same results, errors, promises and properties as without it', async ({
  context,
}) => {
  const [plain, hooked] = [await context.newPage(), await context.newPage()];
  await open(plain, { hook: false });
  await open(hooked, {});
  const expected = await plain.evaluate(behaviour);
  expect(expected.length).toBeGreaterThan(80);
  expect(await hooked.evaluate(behaviour)).toEqual(expected);
  // The comparison is worth something only if one of the two pages has the hook.
  const events = (page: Page) => page.evaluate(() => seen.length);
  expect(await events(plain)).toBe(0);
  expect(await events(hooked)).toBeGreaterThan(5);
});

test('the wrapped functions look native', async ({ page }) => {
  await open(page, {});
  const texts = await page.evaluate(() =>
    [
      CSSStyleSheet.prototype.insertRule,
      Element.prototype.attachShadow,
      Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')!.get!,
      Object.getOwnPropertyDescriptor(StyleSheet.prototype, 'disabled')!.set!,
    ].map((f) => Function.prototype.toString.call(f)),
  );
  expect(new Set(texts)).toEqual(new Set(['function () { [native code] }']));
});

test('a second injection wraps nothing', async ({ page }) => {
  await open(page, {});
  await page.evaluate(() => {
    const functions = () => [
      CSSStyleSheet.prototype.insertRule,
      CSSStyleRule.prototype.insertRule,
      Element.prototype.attachShadow,
      Object.getOwnPropertyDescriptor(Document.prototype, 'adoptedStyleSheets')!.set,
    ];
    Object.assign(globalThis, { functions, first: functions() });
  });
  await page.addScriptTag({ path: HOOK });
  const isSame = await page.evaluate(() => {
    const { functions, first } = globalThis as unknown as Record<string, unknown> & {
      functions(): unknown[];
      first: unknown[];
    };
    return functions().map((f, i) => f === first[i]);
  });
  expect(isSame).toEqual([true, true, true, true]);
  const { later } = await eventsOf(page, () => style.sheet!.insertRule('e{}'));
  expect(later).toEqual([['sheet', 'style']]);
});

test('works for subclasses and for objects of another frame', async ({ page }) => {
  await open(page, {});
  const result = await page.evaluate(async () => {
    class Card extends HTMLElement {
      // A field like this hides the property of the DOM.
      override isConnected = false as never;
      override attachShadow(options: ShadowRootInit) {
        return super.attachShadow(options);
      }
    }
    customElements.define('x-card', Card);
    const card = document.createElement('x-card');
    card.id = 'card';
    document.body.append(card);
    const root = card.attachShadow({ mode: 'closed' });

    class Sheet extends CSSStyleSheet {}
    const index = new Sheet().insertRule('a{}');

    const frame = document.createElement('iframe');
    document.body.append(frame);
    const inside = frame.contentDocument!;
    const style = inside.createElement('style');
    inside.head.append(style);
    let foreign = 0;
    inside.addEventListener('okdark:sheet', () => foreign++);
    CSSStyleSheet.prototype.insertRule.call(style.sheet, 'a{}');
    const rules = style.sheet!.cssRules.length;
    await 0;
    return { root: root instanceof ShadowRoot, index, foreign, rules, seen };
  });
  expect(result).toEqual({
    root: true,
    index: 0,
    foreign: 1,
    rules: 1,
    seen: [
      ['root', 'card'],
      ['sheet', 'document'],
    ],
  });
});

test('leaves frozen prototypes alone and misses only those', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await open(page, {
    before: () => {
      Object.freeze(CSSStyleSheet.prototype);
      // As in a version of Chrome that inherits the two from CSSGroupingRule.
      delete (CSSStyleRule.prototype as Partial<CSSStyleRule>).insertRule;
      Object.defineProperty(StyleSheet.prototype, 'disabled', { value: 'of the page' });
    },
  });
  expect(
    await eventsOf(page, () => {
      style.sheet!.insertRule('e{}', 3);
      (style.sheet!.cssRules[2] as CSSStyleRule).deleteRule(0);
      host.attachShadow({ mode: 'open' });
    }),
  ).toEqual({ now: [['root', 'host']], later: [['group', 'style']] });
  expect(await page.evaluate(() => style.sheet!.disabled)).toBe('of the page');
  expect(errors).toEqual([]);
});

test('a page that breaks its own globals gets no error of ours', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await open(page, {});
  const result = await page.evaluate(async () => {
    const fail = () => {
      throw new Error('broken by the page');
    };
    const wait = setTimeout;
    const repairs: (() => unknown)[] = [];
    const breakAll = (target: object, ...names: string[]) => {
      for (const name of names) {
        const property = Reflect.getOwnPropertyDescriptor(target, name)!;
        repairs[repairs.length] = () => Object.defineProperty(target, name, property);
        const broken = property.get ? { get: fail } : { value: fail };
        Object.defineProperty(target, name, { ...broken, configurable: true });
      }
    };
    // The hook has its own copies of these.
    breakAll(globalThis, 'Event', 'queueMicrotask', 'requestAnimationFrame');
    breakAll(Reflect, 'apply');
    breakAll(EventTarget.prototype, 'dispatchEvent');
    breakAll(Date, 'now');
    breakAll(Node.prototype, 'isConnected');
    const late = document.createElement('div');
    late.id = 'late';
    late.attachShadow({ mode: 'open' });
    const good = [style.sheet!.insertRule('e{}'), host.attachShadow({ mode: 'closed' }).mode];
    await new Promise((done) => wait(done, 50));
    document.body.append(late);
    await new Promise((done) => wait(done, 50));
    const events = seen.splice(0);

    // And reads these from the page: it can lose an event, and nothing else.
    const sheet = style.sheet!;
    const made = new CSSStyleSheet();
    breakAll(StyleSheet.prototype, 'ownerNode');
    breakAll(CSSRule.prototype, 'parentStyleSheet');
    breakAll(ShadowRoot.prototype, 'host', 'mode');
    breakAll(Element.prototype, 'localName');
    breakAll(Set.prototype, 'has', 'add');
    breakAll(Array.prototype, 'push', 'filter');
    const root = document.createElement('div').attachShadow({ mode: 'open' });
    root.adoptedStyleSheets = [made];
    const results = [
      sheet.insertRule('e{}'),
      (sheet.cssRules[4] as CSSStyleRule).insertRule('& e{}'),
      (await made.replace('a{}')) === made,
      root.adoptedStyleSheets.length,
      document.adoptedStyleSheets.length,
      root instanceof ShadowRoot,
    ];
    await new Promise((done) => wait(done, 50));
    for (const repair of repairs) repair();
    return { good, events, results };
  });
  expect(result).toEqual({
    good: [0, 'closed'],
    events: [
      ['root', 'host'],
      ['sheet', 'style'],
      ['root', 'late'],
    ],
    results: [0, 0, true, 1, 0, true],
  });
  expect(errors).toEqual([]);
});

test.describe('a burst of calls', () => {
  test('is one event per target and kind, and a later task gives the next', async ({ page }) => {
    await open(page, {});
    const counts = await page.evaluate(async () => {
      const counts: Seen[][] = [];
      const [sheet, media] = [style.sheet!, style.sheet!.cssRules[1] as CSSMediaRule];
      for (let i = 0; i < 1000; i++) {
        sheet.insertRule('e{}', 3);
        media.insertRule('e{}');
        link.sheet!.insertRule('e{}');
      }
      await new Promise((done) => setTimeout(done));
      counts.push(seen.splice(0));
      sheet.insertRule('e{}');
      await new Promise((done) => setTimeout(done));
      counts.push(seen.splice(0));
      return counts;
    });
    expect(counts).toEqual([
      [
        ['sheet', 'style'],
        ['sheet', 'link'],
        ['group', 'style'],
      ],
      [['sheet', 'style']],
    ]);
  });

  test('has its event after the last change, in whatever order the page works', async ({
    page,
  }) => {
    await open(page, {});
    const result = await page.evaluate(async () => {
      const elements = Array.from({ length: 3 }, () =>
        document.head.appendChild(document.createElement('style')),
      );
      // What an engine knows that looks at a sheet only when an event of it comes.
      const known = new Map<Node, number>();
      let events = 0;
      document.addEventListener('okdark:sheet', ({ target }) => {
        events++;
        known.set(target as Node, (target as HTMLStyleElement).sheet!.cssRules.length);
      });
      let seed = 3;
      const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
      const act = (depth: number) => {
        for (let i = next(4); i >= 0; i--) {
          if (next(3) || depth > 3) elements[next(3)]!.sheet!.insertRule('a{}');
          else if (next(3) === 0) document.body.append(String(depth));
          else if (next(2)) queueMicrotask(() => act(depth + 1));
          else void Promise.resolve().then(() => act(depth + 1));
        }
      };
      new MutationObserver((records) => act(records.length)).observe(document.body, {
        childList: true,
      });
      const { port1, port2 } = new MessageChannel();
      const wrong: number[] = [];
      let calls = 0;
      for (let round = 0; round < 2_000; round++) {
        act(0);
        await new Promise<unknown>((done) => {
          port1.onmessage = done;
          port2.postMessage(0);
        });
        for (const element of elements) {
          const { length } = element.sheet!.cssRules;
          if (length !== (known.get(element) ?? 0)) wrong.push(round);
          if (length < 200) continue;
          calls += length;
          // New text gives a new, empty sheet.
          element.replaceChildren(' ');
          known.delete(element);
        }
      }
      return { wrong, events, calls };
    });
    expect(result.wrong).toEqual([]);
    expect(result.events).toBeGreaterThan(2_000);
    expect(result.calls).toBeGreaterThan(result.events);
  });

  test('is not lost with a host that leaves the page in the same task', async ({ page }) => {
    await open(page, {});
    const { now } = await eventsOf(page, () => {
      const root = host.attachShadow({ mode: 'open' });
      root.adoptedStyleSheets = [new CSSStyleSheet()];
      host.remove();
    });
    expect(now).toEqual([
      ['root', 'host'],
      ['sheet', 'host'],
    ]);
  });
});

test('a push into adoptedStyleSheets is one event, and the engine finds the sheet', async ({
  page,
}) => {
  await open(page, {
    // The engine reads this property in a world without the hook.
    before: () => {
      const read = (proto: object) =>
        Object.getOwnPropertyDescriptor(proto, 'adoptedStyleSheets')!.get!;
      const natives = [read(Document.prototype), read(ShadowRoot.prototype)];
      Object.assign(globalThis, { natives });
    },
  });
  const result = await page.evaluate(async () => {
    const [ofDocument, ofRoot] = (globalThis as unknown as { natives: (() => object[])[] }).natives;
    const root = host.attachShadow({ mode: 'open' });
    const detached = document.createElement('x-a').attachShadow({ mode: 'open' });
    let wasted = 0;
    detached.host.addEventListener('okdark:sheet', () => wasted++);
    await 0;
    seen.length = 0;
    const found: number[][] = [];
    document.addEventListener('okdark:sheet', () =>
      queueMicrotask(() => {
        found.push([ofDocument!.call(document).length, ofRoot!.call(root).length]);
      }),
    );
    document.adoptedStyleSheets.push(new CSSStyleSheet());
    root.adoptedStyleSheets.push(new CSSStyleSheet(), new CSSStyleSheet());
    detached.adoptedStyleSheets.push(new CSSStyleSheet());
    await new Promise((done) => setTimeout(done));
    return { seen, found, wasted };
  });
  expect(result).toEqual({
    wasted: 0,
    seen: [
      ['sheet', 'host'],
      ['sheet', 'document'],
    ],
    found: [
      [1, 2],
      [1, 2],
    ],
  });
});

test.describe('a shadow root on a host that is not in the page', () => {
  /** Before the hook: a clock that can be set forward, and a count of the frames it asks for. */
  function instrument() {
    const { now } = Date;
    const nextFrame = requestAnimationFrame;
    const state = { ahead: 0, frames: 0 };
    Object.assign(globalThis, { state });
    Date.now = () => now() + state.ahead;
    globalThis.requestAnimationFrame = (callback) => {
      state.frames++;
      return nextFrame(callback);
    };
  }
  type State = { ahead: number; frames: number };
  const framesIn = (page: Page, ms: number) =>
    page.evaluate(async (wait) => {
      const { state } = globalThis as unknown as { state: State };
      const before = state.frames;
      await new Promise((done) => setTimeout(done, wait));
      return state.frames - before;
    }, ms);

  for (const [tag, mode, isRetried] of [
    ['div', 'open', true],
    ['div', 'closed', true],
    ['x-card', 'closed', true],
    // The engine finds this one by itself.
    ['x-card', 'open', false],
  ] as const) {
    const verb = isRetried ? 'is reported when it gets there' : 'is not reported';
    test(`${mode} root of <${tag}> ${verb}`, async ({ page }) => {
      await open(page, { before: instrument });
      const result = await page.evaluate(
        async ({ tag, mode }) => {
          const make = (id: string) => {
            const element = document.createElement(tag);
            element.id = id;
            element.attachShadow({ mode });
            return element;
          };
          const log: Record<string, Seen[]> = {};
          document.body.append(make('same-task'));
          log.atOnce = seen.splice(0);
          await 0;
          log.inTheMicrotask = seen.splice(0);

          const late = make('late');
          await new Promise((done) => setTimeout(done, 60));
          log.whileDetached = seen.splice(0);
          document.body.append(late);
          await new Promise((done) => requestAnimationFrame(() => setTimeout(done)));
          log.inTheNextFrame = seen.splice(0);
          return log;
        },
        { tag, mode },
      );
      expect(result).toEqual({
        atOnce: [],
        inTheMicrotask: isRetried ? [['root', 'same-task']] : [],
        whileDetached: [],
        inTheNextFrame: isRetried ? [['root', 'late']] : [],
      });
      expect(await framesIn(page, 100)).toBe(0);
    });
  }

  test('is looked for in frames for 10 seconds at most', async ({ page }) => {
    await open(page, { before: instrument });
    await page.evaluate(() => {
      const kept = document.createElement('div');
      kept.id = 'kept';
      kept.attachShadow({ mode: 'open' });
      Object.assign(globalThis, { kept });
    });
    expect(await framesIn(page, 200)).toBeGreaterThan(1);
    const setAhead = (ms: number) =>
      page.evaluate((ahead) => {
        (globalThis as unknown as { state: State }).state.ahead = ahead;
      }, ms);
    await setAhead(9_000);
    expect(await framesIn(page, 200)).toBeGreaterThan(1);
    await setAhead(10_100);
    await framesIn(page, 100);
    expect(await framesIn(page, 200)).toBe(0);
    await page.evaluate(() => document.body.append((globalThis as unknown as { kept: Node }).kept));
    await framesIn(page, 100);
    expect(await page.evaluate(() => seen)).toEqual([]);
  });

  test('is forgotten with its host', async ({ page }) => {
    await open(page, { before: instrument });
    await page.evaluate(() => {
      for (let i = 0; i < 100; i++) document.createElement('div').attachShadow({ mode: 'open' });
    });
    expect(await framesIn(page, 100)).toBeGreaterThan(0);
    await page.requestGC();
    await framesIn(page, 100);
    expect(await framesIn(page, 200)).toBe(0);
  });
});

test.describe('when the engine asks', () => {
  for (const hook of [true, false]) {
    test(`styles are ${hook ? 'brought up to date' : 'not, without the hook'}`, async ({
      page,
    }) => {
      await open(page, { hook });
      const running = await page.evaluate(() => {
        const box = document.body.appendChild(document.createElement('div'));
        box.style.cssText = 'transition: color 9s; color: red';
        document.dispatchEvent(new Event('okdark:style'));
        // a new element has no transition until it has had a style
        box.style.color = 'blue';
        return box.getAnimations().length;
      });
      expect(running).toBe(hook ? 1 : 0);
    });
  }

  for (const [policy, answers] of [
    ['', ['load', 'load']],
    ['img-src data:', ['load', 'error']],
    ["img-src 'none'", ['error', 'error']],
  ] as const) {
    test(`it learns what this policy allows: ${policy || 'none'}`, async ({ page }) => {
      await open(page, { policy });
      const told = await page.evaluate(async () => {
        const dot = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEAAAAALAAAAAABAAEAAAIA';
        const copy = URL.createObjectURL(await (await fetch(dot)).blob());
        const all: string[] = [];
        for (const detail of [dot, copy]) {
          all.push(
            await new Promise<string>((tell) => {
              for (const kind of ['load', 'error']) {
                document.addEventListener(`okdark:${kind}`, () => tell(kind), { once: true });
              }
              document.dispatchEvent(new CustomEvent('okdark:style', { detail }));
            }),
          );
        }
        return all;
      });
      expect(told).toEqual(answers);
    });
  }
});

test('100 000 insertRule calls', async ({ context }) => {
  const [plain, hooked] = [await context.newPage(), await context.newPage()];
  await open(plain, { hook: false });
  await open(hooked, {});
  const time = (page: Page) =>
    page.evaluate(async () => {
      const { sheet } = document.head.appendChild(document.createElement('style'));
      seen.length = 0;
      const start = performance.now();
      for (let i = 0; i < 100_000; i++) sheet!.insertRule('a{color:red}', i);
      const ms = performance.now() - start;
      await 0;
      (sheet!.ownerNode as Element).remove();
      return { ms, events: seen.length };
    });
  const times: { plain: number[]; hooked: number[] } = { plain: [], hooked: [] };
  for (let round = 0; round < 5; round++) {
    times.plain.push((await time(plain)).ms);
    const { ms, events } = await time(hooked);
    times.hooked.push(ms);
    expect(events).toBe(1);
  }
  const [without, withHook] = [Math.min(...times.plain), Math.min(...times.hooked)];
  console.log(
    `100 000 insertRule calls: ${without.toFixed(1)} ms, with the hook ${withHook.toFixed(1)} ms: ` +
      `${((withHook - without) / 100).toFixed(3)} us more per call`,
  );
});
