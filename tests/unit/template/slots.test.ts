import { describe, expect, it } from 'vitest';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { DEFAULTS, literalOut, PRESETS } from '../../../src/core/color/roles.ts';
import {
  alphaSlot,
  dynamicSlot,
  literalSlot,
  makeRender,
  pictureSlot,
  SHADE,
  stopSlot,
  svgSlot,
} from '../../../src/core/template/slots.ts';

const render = makeRender(DEFAULTS);

describe('makeRender', () => {
  it('fills every kind of slot', () => {
    expect(render(`a:${literalSlot('bg', '#fff')};b`)).toBe('a:rgb(18, 18, 18);b');
    expect(render(alphaSlot('bg', 'rgb(255 255 255)', 'var(--a)'))).toBe(
      'rgb(18 18 18 / var(--a))',
    );
    expect(render(dynamicSlot('fg', 'var(--x, "a")'))).toBe(
      cssForm('fg', 'var(--x, "a")', DEFAULTS),
    );
    expect(render(svgSlot('fg', '#000'))).toBe(
      encodeURIComponent(literalOut('#000', 'fg', DEFAULTS)!),
    );
  });

  it('knows a faint colour, and where it is part of a fade', () => {
    const faint = 'rgba(255, 255, 255, 0.1)';
    expect(render(literalSlot('bg', faint))).toBe('rgba(255, 255, 255, 0.1)');
    expect(render(stopSlot('bg', faint))).toBe('rgba(18, 18, 18, 0.1)');
    // the same text in one template, whichever comes first
    expect(render(stopSlot('bg', faint) + literalSlot('bg', faint))).toBe(
      'rgba(18, 18, 18, 0.1)rgba(255, 255, 255, 0.1)',
    );
  });

  it('asks for the alpha only of an expression that can have one', () => {
    const sheer = (role: 'bg' | 'fg', text: string, isStop?: boolean) =>
      render(dynamicSlot(role, text, isStop)).includes('* alpha');
    expect(sheer('bg', 'rgb(var(--a) / .1)')).toBe(true);
    expect(sheer('bg', 'color-mix(in srgb, red 5%, transparent)')).toBe(true);
    expect(sheer('bg', 'rgba(var(--a), .1)')).toBe(true);
    expect(sheer('bg', 'var(--a)')).toBe(false);
    expect(sheer('fg', 'rgb(var(--a) / .1)')).toBe(false);
    expect(sheer('bg', 'rgb(var(--a) / .1)', true)).toBe(false);
  });

  it('names the colour of the page beside each one that is another', () => {
    const both = makeRender(DEFAULTS, { keeps: true });
    expect(both(literalSlot('bg', '#fff'))).toBe('light-dark(#fff,#121212)');
    expect(both(literalSlot('bg', 'rgb(255 255 255 / .9)'))).toBe(
      'light-dark(rgb(255 255 255 / .9),rgba(18, 18, 18, 0.9))',
    );
    expect(both(literalSlot('bg', '#000'))).toBe('#000');
    expect(both(literalSlot('fg', 'White'))).toBe('White');
    expect(both(stopSlot('bg', 'rgb(255 255 255 / 0)'))).toBe(
      'light-dark(rgb(255 255 255 / 0),rgba(18, 18, 18, 0))',
    );
    expect(both(alphaSlot('bg', 'rgb(255 255 255)', 'var(--a)'))).toBe(
      'light-dark(rgb(255 255 255 / var(--a)),rgb(18 18 18 / var(--a)))',
    );
    expect(both(alphaSlot('bg', 'rgb(0 0 0)', 'var(--a)'))).toBe('rgb(0 0 0 / var(--a))');
    expect(both(dynamicSlot('fg', 'var(--x)'))).toBe(
      `light-dark(var(--x),${cssForm('fg', 'var(--x)', DEFAULTS)})`,
    );
    expect(both(svgSlot('fg', '#000'))).toBe(render(svgSlot('fg', '#000')));
    expect(both.sourcesOf('bg', 'rgb(18, 18, 18)', [])).toContain('#fff');
  });

  it('leaves text without slots alone', () => {
    expect(render('.a{color:red}')).toBe('.a{color:red}');
    expect(render('')).toBe('');
  });

  it('a url() token can give way to a custom property', () => {
    const names = new Map([['url("b.png")', '--dm--p0']]);
    const draw = makeRender(DEFAULTS, { names });
    const template = `a:${pictureSlot('url("a.png")')}, ${pictureSlot('url("b.png")')};`;
    expect(draw(template)).toBe('a:url("a.png"), var(--dm--p0,url("b.png"));');
    expect(render(template)).toBe('a:url("a.png"), url("b.png");');
    // a kept element shows the one of the page
    expect(makeRender(DEFAULTS, { names, keeps: true })(template)).toBe(
      'a:url("a.png"), if(style(--dm--keep):url("b.png");else:var(--dm--p0,url("b.png")));',
    );
  });

  it.each(Object.entries(PRESETS))('white under the shade is the ground of %s', (_name, params) => {
    const draw = makeRender(params);
    const ground = parseInt(draw(literalSlot('bg', '#fff')).slice(4));
    expect(Math.abs(255 * (1 - Number(draw(SHADE))) - ground)).toBeLessThan(1.2);
    // the browser writes a computed filter this way, and ours is found by its text
    expect(draw(SHADE)).toBe(String(Number(draw(SHADE))));
  });

  it('names the colours that a made one can come from', () => {
    const draw = makeRender(DEFAULTS);
    const from = (role: 'bg' | 'fg', made: string, ...more: string[]) =>
      draw.sourcesOf(role, made, more);
    expect(from('bg', 'rgb(18, 18, 18)')).toEqual([]);
    for (const color of ['#fff', '#eee', '#121212']) draw(literalSlot('bg', color));
    draw(stopSlot('bg', 'white'));
    // a dark ground stays as it is, so it may be one of the page as well
    expect(from('bg', 'rgb(18, 18, 18)')).toEqual(['#fff', '#121212']);
    expect(from('fg', 'rgb(18, 18, 18)')).toEqual([]);
    // a colour that the browser has made, of a variable
    expect(from('bg', 'oklch(0.182029 0.0000398389 none)', 'hsl(0 0% 100%)', '#ddd')).toEqual([
      ...['#fff', '#121212', 'hsl(0 0% 100%)'],
    ]);
    expect(from('bg', 'rgba(18, 18, 18, 0.9)', 'rgb(255 255 255 / .9)')).toHaveLength(1);
    expect(from('bg', 'none')).toEqual([]);
    // the first ones are forgotten when there are too many
    for (let i = 0; i < 5000; i++) draw.made('bg', `rgb(${i >> 8} ${i & 255} 255)`);
    expect(from('bg', 'rgb(18, 18, 18)')).toEqual([]);
    expect(from('bg', 'rgb(18, 18, 18)', '#fff')).toEqual(['#fff']);
  });

  it('gives other text for other parameters, from the same template', () => {
    const template = `.a{color:${literalSlot('fg', '#222')};background-color:${literalSlot('bg', '#fff')}}`;
    const oled = makeRender(PRESETS.oled)(template);
    expect(oled).toContain('background-color:rgb(0, 0, 0)');
    expect(oled).not.toBe(render(template));
  });

  it('never joins a half slot with the next real one', () => {
    const template = `--a:\x01Db\x02 x;color:${literalSlot('bg', '#fff')}`;
    expect(render(template)).toBe('--a:\x01Db\x02 x;color:rgb(18, 18, 18)');
  });

  it('leaves marks alone that are no slot of ours', () => {
    for (const text of [
      '\x01',
      '\x01\x03',
      '\x01Lx\x02red\x03',
      '\x01Zb\x02red\x03',
      '\x01Lbred\x03',
    ]) {
      expect(render(`a${text}b`)).toBe(`a${text}b`);
    }
  });
});
