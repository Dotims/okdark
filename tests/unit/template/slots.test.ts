import { describe, expect, it } from 'vitest';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { DEFAULTS, literalOut, PRESETS } from '../../../src/core/color/roles.ts';
import {
  alphaSlot,
  dynamicSlot,
  literalSlot,
  makeRender,
  pictureSlot,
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

  it('leaves text without slots alone', () => {
    expect(render('.a{color:red}')).toBe('.a{color:red}');
    expect(render('')).toBe('');
  });

  it('a url() token stays until there is another picture for it', () => {
    const pictures = new Map<string, string>();
    const draw = makeRender(DEFAULTS, pictures);
    const template = `a:${pictureSlot('url("a.png")')}, ${pictureSlot('url("b.png")')};`;
    expect(draw(template)).toBe('a:url("a.png"), url("b.png");');
    pictures.set('url("b.png")', 'url("blob:1")');
    expect(draw(template)).toBe('a:url("a.png"), url("blob:1");');
    expect(render(template)).toBe('a:url("a.png"), url("b.png");');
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
