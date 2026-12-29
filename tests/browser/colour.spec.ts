import { expect, test } from '@playwright/test';
import { PRESETS } from '../../src/core/color/roles.ts';
import { engineSource, pageUrl } from './engine.ts';

// prettier-ignore
const NAMED = ['aliceblue', 'antiquewhite', 'aqua', 'aquamarine', 'azure', 'beige', 'bisque', 'black', 'blanchedalmond', 'blue', 'blueviolet', 'brown', 'burlywood', 'cadetblue', 'chartreuse', 'chocolate', 'coral', 'cornflowerblue', 'cornsilk', 'crimson', 'cyan', 'darkblue', 'darkcyan', 'darkgoldenrod', 'darkgray', 'darkgreen', 'darkgrey', 'darkkhaki', 'darkmagenta', 'darkolivegreen', 'darkorange', 'darkorchid', 'darkred', 'darksalmon', 'darkseagreen', 'darkslateblue', 'darkslategray', 'darkslategrey', 'darkturquoise', 'darkviolet', 'deeppink', 'deepskyblue', 'dimgray', 'dimgrey', 'dodgerblue', 'firebrick', 'floralwhite', 'forestgreen', 'fuchsia', 'gainsboro', 'ghostwhite', 'gold', 'goldenrod', 'gray', 'green', 'greenyellow', 'grey', 'honeydew', 'hotpink', 'indianred', 'indigo', 'ivory', 'khaki', 'lavender', 'lavenderblush', 'lawngreen', 'lemonchiffon', 'lightblue', 'lightcoral', 'lightcyan', 'lightgoldenrodyellow', 'lightgray', 'lightgreen', 'lightgrey', 'lightpink', 'lightsalmon', 'lightseagreen', 'lightskyblue', 'lightslategray', 'lightslategrey', 'lightsteelblue', 'lightyellow', 'lime', 'limegreen', 'linen', 'magenta', 'maroon', 'mediumaquamarine', 'mediumblue', 'mediumorchid', 'mediumpurple', 'mediumseagreen', 'mediumslateblue', 'mediumspringgreen', 'mediumturquoise', 'mediumvioletred', 'midnightblue', 'mintcream', 'mistyrose', 'moccasin', 'navajowhite', 'navy', 'oldlace', 'olive', 'olivedrab', 'orange', 'orangered', 'orchid', 'palegoldenrod', 'palegreen', 'paleturquoise', 'palevioletred', 'papayawhip', 'peachpuff', 'peru', 'pink', 'plum', 'powderblue', 'purple', 'rebeccapurple', 'red', 'rosybrown', 'royalblue', 'saddlebrown', 'salmon', 'sandybrown', 'seagreen', 'seashell', 'sienna', 'silver', 'skyblue', 'slateblue', 'slategray', 'slategrey', 'snow', 'springgreen', 'steelblue', 'tan', 'teal', 'thistle', 'tomato', 'turquoise', 'violet', 'wheat', 'white', 'whitesmoke', 'yellow', 'yellowgreen'];

test.beforeEach(async ({ page }) => {
  await page.goto(pageUrl('fuzz.html'));
  await page.evaluate(await engineSource());
});

test('the CSS forms equal the JavaScript transform on 1509 colours', async ({ page }) => {
  const { cases, worst } = await page.evaluate(() => {
    const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const probe = document.body.appendChild(document.createElement('div'));
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    // prettier-ignore
    const colours = ['#ffffff', '#000000', '#ffff00', '#00ffff', '#ff00ff', '#ff0000', '#00ff00', '#0000ff', '#808080'];
    for (let i = 0; i < 1500; i++) {
      const value = Math.floor(rnd() * 0xffffff);
      colours.push(`#${value.toString(16).padStart(6, '0')}`);
    }
    const worst = { bg: { by: 0, at: '' }, fg: { by: 0, at: '' }, bd: { by: 0, at: '' } };
    let cases = 0;
    for (const colour of colours) {
      for (const role of ['bg', 'fg', 'bd'] as const) {
        const js = window.__dmLiteral(colour, role)!;
        const [, r, g, b] = /rgba?\((\d+), (\d+), (\d+)/.exec(js)!;
        probe.style.backgroundColor = window.__dmRCS[role](colour);
        const css = getComputedStyle(probe).backgroundColor;
        cx.clearRect(0, 0, 1, 1);
        cx.fillStyle = css;
        cx.fillRect(0, 0, 1, 1);
        const px = cx.getImageData(0, 0, 1, 1).data;
        const by = Math.max(Math.abs(+r! - px[0]!), Math.abs(+g! - px[1]!), Math.abs(+b! - px[2]!));
        cases++;
        if (by > worst[role].by) worst[role] = { by, at: `${colour}: ${js} in JS, ${css} in CSS` };
      }
    }
    return { cases, worst };
  });
  console.log(`${cases} cases, largest difference per channel`, worst);
  expect(cases).toBe(4527);
  for (const [role, { by, at }] of Object.entries(worst)) {
    expect(by, `${role} ${at}`).toBeLessThanOrEqual(1);
  }
});

for (const [name, params] of Object.entries(PRESETS)) {
  test(`the CSS forms equal the JavaScript transform on pale colours, ${name}`, async ({
    page,
  }) => {
    await page.goto(pageUrl('fuzz.html'));
    await page.evaluate((params) => void (window.__dmParamOverride = params), params);
    await page.evaluate(await engineSource());
    const wrong = await page.evaluate(() => {
      const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
      const probe = document.body.appendChild(document.createElement('div'));
      const bytes = (color: string) => {
        probe.style.backgroundColor = '';
        probe.style.backgroundColor = color;
        cx.fillStyle = getComputedStyle(probe).backgroundColor;
        cx.fillRect(0, 0, 1, 1);
        return [...cx.getImageData(0, 0, 1, 1).data];
      };
      const wrong: string[] = [];
      for (let v = 255; v > 120; v--) {
        for (const color of [
          [v, v, v],
          [v, v, v - 9],
          [v - 40, v - 15, v],
          [v, v - 60, v - 90],
        ]) {
          for (const role of ['bg', 'bd'] as const) {
            const text = `rgb(${color.join(', ')})`;
            const [js, css] = [window.__dmLiteral(text, role)!, window.__dmRCS[role](text)];
            const [x, y] = [bytes(js), bytes(css)];
            if (x.some((v, i) => Math.abs(v - y[i]!) > 1))
              wrong.push(`${text} ${role}: ${x}, ${y}`);
          }
        }
      }
      return wrong;
    });
    expect(wrong).toEqual([]);
  });
}

test('the CSS forms equal the JavaScript transform on see-through colours', async ({ page }) => {
  const { cases, worst } = await page.evaluate(() => {
    const cx = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const probe = document.body.appendChild(document.createElement('div'));
    // the colour without its alpha: a pixel of a faint one would hold too few steps
    const solid = (color: string) => {
      probe.style.backgroundColor = '';
      probe.style.backgroundColor = `color(from ${color} srgb r g b / 1)`;
      cx.fillStyle = getComputedStyle(probe).backgroundColor;
      cx.fillRect(0, 0, 1, 1);
      return [...cx.getImageData(0, 0, 1, 1).data];
    };
    const alpha = (color: string) => {
      probe.style.backgroundColor = '';
      probe.style.backgroundColor = `color(from ${color} srgb alpha alpha alpha / 1)`;
      return parseFloat(getComputedStyle(probe).backgroundColor.slice(11));
    };
    let seed = 11;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    const worst = { by: 0, at: '' };
    let cases = 0;
    for (let i = 0; i < 300; i++) {
      const rgb = i ? [rnd(256), rnd(256), rnd(256)] : [255, 255, 255];
      for (const a of [0.02, 0.1, 0.2, 0.3, 0.302, 0.306, 0.31, 0.5, 0.9]) {
        const color = `rgba(${rgb.join(', ')}, ${a})`;
        for (const role of ['bg', 'bd'] as const) {
          const [js, css] = [window.__dmLiteral(color, role)!, window.__dmRCS[role](color, true)];
          const [x, y] = [solid(js), solid(css)];
          const by = Math.max(
            ...x.map((v, k) => Math.abs(v - y[k]!)),
            100 * Math.abs(alpha(js) - alpha(css)),
          );
          cases++;
          if (by > worst.by)
            Object.assign(worst, { by, at: `${color} as ${role}: ${x} in JS, ${y} in CSS` });
        }
      }
    }
    return { cases, worst };
  });
  console.log(`${cases} cases, largest difference per channel`, worst);
  expect(cases).toBe(5400);
  expect(worst.by, worst.at).toBeLessThanOrEqual(1);
});

test('every named colour means what the browser means by it', async ({ page }) => {
  const wrong = await page.evaluate((names) => {
    const cx = document.createElement('canvas').getContext('2d')!;
    return names.flatMap((name) => {
      cx.fillStyle = '#010203';
      cx.fillStyle = name;
      const hex = cx.fillStyle;
      if (hex === '#010203') return [`${name}: the browser does not know it`];
      return (['bg', 'fg', 'bd'] as const).flatMap((role) => {
        const [got, want] = [window.__dmLiteral(name, role), window.__dmLiteral(hex, role)];
        return got !== null && got === want
          ? []
          : [`${name} as ${role}: ${got}, ${hex} is ${want}`];
      });
    });
  }, NAMED);
  expect(wrong).toEqual([]);
  expect(new Set(NAMED).size).toBe(148);
});
