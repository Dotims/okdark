import { expect, test } from '@playwright/test';
import { engineSource, pageUrl } from './engine.ts';

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await engineSource());
});

test('an old HTML colour is read as the browser reads it', async ({ page }) => {
  const { cases, wrong } = await page.evaluate(() => {
    let seed = 3;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const parts = [
      '0',
      '7',
      'a',
      'F',
      'g',
      'Z',
      '#',
      ' ',
      '\t',
      '(',
      ',',
      '-',
      '00',
      'ff',
      '\u{1f600}',
      'é',
    ];
    // prettier-ignore
    const values = ['', ' ', '#', '#fff', '#FFFF', '#fffff', '#12345678', 'red', ' Red ', 'transparent', 'rgb(1,2,3)', 'inherit', 'currentcolor', 'none'];
    while (values.length < 4000) {
      const size = rnd(20) ? rnd(14) : 120 + rnd(30);
      values.push(
        (rnd(3) ? '' : '#') + Array.from({ length: size }, () => parts[rnd(parts.length)]).join(''),
      );
    }
    const font = document.body.appendChild(document.createElement('font'));
    document.body.style.color = 'rgb(1, 2, 3)';
    const cx = document.createElement('canvas').getContext('2d')!;
    const wrong = values.flatMap((value) => {
      font.setAttribute('color', value);
      const color = getComputedStyle(font).color;
      cx.fillStyle = color;
      const [is, got] = [color === 'rgb(1, 2, 3)' ? null : cx.fillStyle, window.__dmLegacy(value)];
      return is === got ? [] : [`${JSON.stringify(value)}: ${got}, the browser has ${is}`];
    });
    return { cases: values.length, wrong };
  });
  expect(wrong.slice(0, 5)).toEqual([]);
  expect(cases).toBe(4000);
});

test('the first cascade layer of a sheet is found', async ({ page }) => {
  const layers = await page.evaluate(() =>
    [
      '.a{color:red} @layer one, two; @layer two{.a{color:red}}',
      '@layer two{.a{color:red}} @layer one{.a{color:red}}',
      '@layer a.b{.a{color:red}}',
      '@layer a{@layer b{.a{color:red}}}',
      '@layer{.a{color:red}} @layer one{.a{color:red}}',
      '@layer a, c; @layer c{.a{color:red}} @layer a{.a{color:red} @layer x{.a{color:red}}}',
      '@layer a{@layer{.a{color:red}} @layer b{.a{color:red}}}',
      '@supports (color:red){@layer one{.a{color:red}}}',
      '@media (min-width:99999px){@layer never{.a{color:red}}} @layer one{.a{color:red}}',
      '.a{color:red}',
    ].map((css) => window.__dmLayer(css) ?? null),
  );
  expect(layers).toEqual(['one', 'two', 'a.b', 'a.b', '', 'a.x', 'a.b', null, 'one', null]);
});
