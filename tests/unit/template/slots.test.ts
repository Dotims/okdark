import { describe, expect, it } from 'vitest';
import { cssForm } from '../../../src/core/color/css-form.ts';
import { DEFAULTS, literalOut, PRESETS } from '../../../src/core/color/roles.ts';
import {
  alphaSlot,
  dynamicSlot,
  literalSlot,
  makeRender,
  svgSlot,
} from '../../../src/core/template/slots.ts';

const render = makeRender(DEFAULTS);

describe('makeRender', () => {
  it('fills the four kinds of slots', () => {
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

  it('leaves text without slots alone', () => {
    expect(render('.a{color:red}')).toBe('.a{color:red}');
    expect(render('')).toBe('');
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
