import { describe, expect, it, vi } from 'vitest';
import type { Known } from '../../../src/engine/cache.ts';

vi.stubGlobal('self', { origin: 'https://site.example' });
const { pack, unpack } = await import('../../../src/engine/cache.ts');

const known = (): Known => ({
  template: {
    head: '@layer a, b;',
    parts: ['.a{color:\x01L f \x02#fff\x03}\n', '.b\\:c::after{content:"ą\\a 😀"}', ''],
    stats: { rules: 21, declarations: 40, errors: 0 } as unknown as Known['template']['stats'],
    levels: new Map(),
  },
  names: [
    ['--x', 1, 2],
    ['--ż"y', 0, 0],
  ],
  whole: '1.2.3',
});

describe('pack() and unpack()', () => {
  it('give back what was kept', async () => {
    const before = known();
    const { template, names, whole } = await unpack(await pack(before));
    expect(template.head).toBe(before.template.head);
    expect(template.parts.join('')).toBe(before.template.parts.join(''));
    expect(template.stats).toEqual(before.template.stats);
    expect(names).toEqual(before.names);
    expect(whole).toBe(before.whole);
  });

  it('write the level that the text of a sheet was made for', async () => {
    const { template } = await unpack(await pack(known()));
    expect([...template.levels]).toEqual([
      ['--x', 1],
      ['--ż"y', 0],
    ]);
  });

  it('write the same text for the same template, and a short one for a long template', async () => {
    const long = known();
    long.template.parts = Array.from(
      { length: 5000 },
      (_, i) => `.r${i}{color:\x01L f \x02red\x03}`,
    );
    const text = await pack(long);
    expect(await pack(long)).toBe(text);
    expect(text.length).toBeLessThan(long.template.parts.join('').length / 4);
  });

  it('fail for a text that is broken', async () => {
    const text = await pack(known());
    await expect(
      unpack(text.slice(0, text.length / 2 - ((text.length / 2) % 4))),
    ).rejects.toThrow();
    await expect(unpack('not base64!')).rejects.toThrow();
  });
});
