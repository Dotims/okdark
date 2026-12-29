import { describe, expect, it } from 'vitest';
import { hashOf, newHash } from '../../src/core/hash.ts';

const TEXT = Array.from({ length: 300 }, (_, i) => `.r${i} { color: rgb(${i}, 0, 0) }`).join('\n');

describe('hashOf()', () => {
  it('is the same for the same text', () => {
    expect(hashOf(TEXT)).toBe(hashOf(`${TEXT.slice(0, 77)}${TEXT.slice(77)}`));
  });

  it('is another one when a single character is another one', () => {
    const seen = new Set([hashOf(TEXT)]);
    for (let i = 0; i < TEXT.length; i += 7) {
      seen.add(hashOf(`${TEXT.slice(0, i)}#${TEXT.slice(i + 1)}`));
    }
    const places = Math.ceil(TEXT.length / 7);
    expect(seen.size).toBe(1 + places);
  });

  it('sees the order, the length and characters outside of ASCII', () => {
    const texts = [
      '',
      ' ',
      '  ',
      'ab',
      'ba',
      'abc',
      'abc\0',
      'ą',
      'a\u0105',
      '\u0105a',
      '😀',
      '😁',
    ];
    expect(new Set(texts.map(hashOf)).size).toBe(texts.length);
  });

  it('is short and holds nothing that a key could stumble over', () => {
    expect(hashOf(TEXT)).toMatch(/^[0-9a-z]+\.[0-9a-z]+\.[0-9a-z]+$/);
  });
});

describe('newHash()', () => {
  it('takes a text in pieces', () => {
    const pieces = (...list: string[]) => {
      const hash = newHash();
      for (const piece of list) hash.add(piece);
      return String(hash);
    };
    expect(pieces('ab', 'cd')).toBe(pieces('ab', 'cd'));
    expect(pieces('ab', 'cd')).not.toBe(pieces('cd', 'ab'));
    expect(pieces('ab', 'cd')).not.toBe(pieces('ab', 'ce'));
  });
});
