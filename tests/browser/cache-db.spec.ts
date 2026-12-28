import { expect, test, type Page } from '@playwright/test';
import { build } from 'esbuild';

// Defined in the page by the bundle below.
declare const cacheDb: typeof import('../../src/background/cache-db.ts');

let source = '';

test.beforeAll(async () => {
  const result = await build({
    entryPoints: ['src/background/cache-db.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'cacheDb',
    write: false,
  });
  source = result.outputFiles[0]!.text;
});

test.beforeEach(async ({ page }) => {
  await page.route('https://cache.test/', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>cache</title>' }),
  );
  await page.goto('https://cache.test/');
  await page.addScriptTag({ content: source });
});

/** Every row, and what the sizes have to be. */
const audit = (page: Page) =>
  page.evaluate(async () => {
    const done = <T>(request: IDBRequest<T>) =>
      new Promise<T>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await done(indexedDB.open('cache', 1));
    const read = db.transaction(['origins', 'sheets', 'total']);
    const origins = await done(read.objectStore('origins').getAll());
    const keys = await done(read.objectStore('sheets').getAllKeys());
    const texts = await done(read.objectStore('sheets').getAll());
    const total = (await done(read.objectStore('total').get('size'))) ?? 0;
    db.close();
    const sizes = new Map<string, number>();
    keys.forEach((key, i) => {
      const [origin, name] = key as [string, string];
      const size = name.length + texts[i].fp.length + texts[i].tpl.length;
      sizes.set(origin, (sizes.get(origin) ?? 0) + size);
    });
    return {
      total,
      origins: origins.map(({ origin }) => origin),
      sheets: keys.map((key) => (key as string[]).join(' ')),
      sound:
        origins.length === sizes.size &&
        origins.every(({ origin, size }) => sizes.get(origin) === size) &&
        origins.reduce((sum, { size }) => sum + size, 0) === total,
    };
  });

test('gives an origin its own record and nothing else', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const cache = cacheDb.openCache({ origin: 1e3, total: 1e4, build: '1', browser: 161 });
    const entry = (tpl: string) => ({ fp: 'f', tpl, lost: 2, checked: 3 });
    const before = await cache.get('https://a.com');
    await cache.put(
      'https://a.com',
      [
        ['x', entry('A')],
        ['__proto__', entry('P')],
      ],
      [],
      10,
    );
    await cache.put('https://b.com', [['x', entry('B')]], [], 20);
    // A new worker opens the store again.
    const later = cacheDb.openCache({ origin: 1e3, total: 1e4, build: '1', browser: 161 });
    const [a, b] = [await later.get('https://a.com'), await later.get('https://b.com')];
    return {
      before,
      a: { ...a, sheets: Object.entries(a!.sheets) },
      b,
      others: await Promise.all(
        ['https://a.co', 'https://a.com:81', 'http://a.com', ''].map(later.get),
      ),
    };
  });
  const entry = { fp: 'f', lost: 2, checked: 3 };
  expect(result).toEqual({
    before: null,
    a: {
      v: 1,
      build: '1',
      browser: 161,
      at: 10,
      sheets: [
        ['__proto__', { ...entry, tpl: 'P', at: 10 }],
        ['x', { ...entry, tpl: 'A', at: 10 }],
      ],
    },
    b: { v: 1, build: '1', browser: 161, at: 20, sheets: { x: { ...entry, tpl: 'B', at: 20 } } },
    others: [null, null, null, null],
  });
  expect(await audit(page)).toMatchObject({ sound: true });
});

test('merges: a changed entry is replaced, a used one gets a new time', async ({ page }) => {
  const sheets = await page.evaluate(async () => {
    const cache = cacheDb.openCache({ origin: 1e3, total: 1e4, build: '1', browser: 161 });
    const entry = (tpl: string) => ({ fp: '', tpl, lost: 0, checked: 0 });
    await cache.put(
      'https://a.com',
      [
        ['x', entry('1')],
        ['y', entry('1')],
        ['z', entry('1')],
      ],
      [],
      1,
    );
    await cache.put('https://a.com', [['y', entry('22')]], ['x', 'not there'], 2);
    await cache.put('https://a.com', [], [], 3);
    const record = await cache.get('https://a.com');
    return {
      at: record!.at,
      sheets: Object.entries(record!.sheets).map(([k, s]) => [k, s.tpl, s.at]),
    };
  });
  expect(sheets).toEqual({
    at: 2,
    sheets: [
      ['x', '1', 2],
      ['y', '22', 2],
      ['z', '1', 1],
    ],
  });
  expect(await audit(page)).toMatchObject({ sound: true });
});

test('ignores a record of another build or browser and replaces it', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const limits = { origin: 1e3, total: 1e4 };
    const entry = { fp: '', tpl: 'old', lost: 0, checked: 0 };
    const old = cacheDb.openCache({ ...limits, build: '1', browser: 161 });
    await old.put(
      'https://a.com',
      [
        ['x', entry],
        ['y', entry],
      ],
      [],
      1,
    );
    const seen = [];
    for (const [build, browser] of [
      ['2', 161],
      ['1', 162],
    ] as const) {
      const cache = cacheDb.openCache({ ...limits, build, browser });
      seen.push(await cache.get('https://a.com'));
      // The keys that matched belong to the record of the other build.
      await cache.put('https://a.com', [['z', { ...entry, tpl: 'new' }]], ['x'], 2);
      seen.push(Object.keys((await cache.get('https://a.com'))!.sheets));
    }
    seen.push(await old.get('https://a.com'));
    return seen;
  });
  expect(result).toEqual([null, ['z'], null, ['z'], null]);
  expect(await audit(page)).toMatchObject({ sound: true, sheets: ['https://a.com z'] });
});

test('an origin over its limit loses its oldest entries first', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const cache = cacheDb.openCache({ origin: 100, total: 1e4, build: '1', browser: 161 });
    const entry = (length: number) => ({
      fp: '',
      tpl: 'x'.repeat(length - 1),
      lost: 0,
      checked: 0,
    });
    const keys = async () => Object.keys((await cache.get('https://a.com'))?.sheets ?? {}).join('');
    const seen = [];
    await cache.put('https://a.com', [['a', entry(40)]], [], 1);
    await cache.put('https://a.com', [['b', entry(40)]], [], 2);
    await cache.put('https://a.com', [['c', entry(20)]], [], 3);
    seen.push(await keys());
    // "a" was used last, so "b" is the oldest.
    await cache.put('https://a.com', [['d', entry(30)]], ['a'], 4);
    seen.push(await keys());
    // Too big by itself: not stored, and nothing else goes for it. Its older version is not kept.
    await cache.put(
      'https://a.com',
      [
        ['e', entry(101)],
        ['c', entry(101)],
      ],
      [],
      5,
    );
    seen.push(await keys());
    await cache.put('https://a.com', [['f', entry(100)]], [], 6);
    seen.push(await keys());
    return seen;
  });
  expect(result).toEqual(['abc', 'acd', 'ad', 'f']);
  expect(await audit(page)).toMatchObject({ sound: true, total: 100 });
});

test('a store over its limit loses whole origins, the oldest first', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const cache = cacheDb.openCache({ origin: 100, total: 100, build: '1', browser: 161 });
    const entry = (length: number) => ({
      fp: '',
      tpl: 'x'.repeat(length - 1),
      lost: 0,
      checked: 0,
    });
    const put = (name: string, length: number, at: number, used: string[] = []) =>
      cache.put(name, length ? [['a', entry(length)]] : [], used, at);
    const left = async () => {
      const names = ['A', 'B', 'C', 'D'];
      const records = await Promise.all(names.map(cache.get));
      return names.filter((_, i) => records[i]).join('');
    };
    await put('A', 30, 1);
    await put('B', 30, 2);
    await put('C', 40, 3);
    const full = await left();
    await put('A', 0, 4, ['a']);
    await put('D', 10, 5);
    const one = await left();
    await put('D', 90, 6);
    return [full, one, await left()];
  });
  expect(result).toEqual(['ABC', 'ACD', 'D']);
  expect(await audit(page)).toMatchObject({ sound: true, total: 90 });
});

test('counts keys and fingerprints too: nothing is free', async ({ page }) => {
  const count = await page.evaluate(async () => {
    const cache = cacheDb.openCache({ origin: 100, total: 1e4, build: '1', browser: 161 });
    const free = { fp: '', tpl: '', lost: 0, checked: 0 };
    const many = Array.from({ length: 50 }, (_, i): [string, typeof free] => [
      `key ${i}`.padEnd(10),
      free,
    ]);
    await cache.put('https://a.com', many, []);
    await cache.put('https://b.com', [['a', { ...free, fp: 'x'.repeat(100) }]], []);
    return [
      Object.keys((await cache.get('https://a.com'))!.sheets).length,
      await cache.get('https://b.com'),
    ];
  });
  expect(count).toEqual([10, null]);
  expect(await audit(page)).toMatchObject({ sound: true });
});

test('stays sound under many overlapping writes, and clear() empties it', async ({ page }) => {
  const over = await page.evaluate(async () => {
    const limits = { origin: 200, total: 500 };
    const caches = ['1', '2'].map((build) => cacheDb.openCache({ ...limits, build, browser: 161 }));
    let seed = 3;
    const next = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const jobs = Array.from({ length: 400 }, (_, i) => {
      const entries = Array.from({ length: next(4) }, (): [string, never] => {
        const entry = { fp: 'f', tpl: 'x'.repeat(next(230)), lost: 0, checked: 0 };
        return [`k${next(8)}`, entry as never];
      });
      return caches[next(10) ? 0 : 1]!.put(`o${next(6)}`, entries, [`k${next(8)}`], i);
    });
    await Promise.all(jobs);
    return jobs.length;
  });
  expect(over).toBe(400);
  const state = await audit(page);
  expect(state.sound).toBe(true);
  expect(state.total).toBeGreaterThan(0);
  expect(state.total).toBeLessThanOrEqual(500);
  await page.evaluate(() =>
    cacheDb.openCache({ origin: 1, total: 1, build: '1', browser: 1 }).clear(),
  );
  expect(await audit(page)).toEqual({ total: 0, origins: [], sheets: [], sound: true });
});
