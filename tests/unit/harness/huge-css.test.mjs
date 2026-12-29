import { describe, expect, it } from 'vitest';
import css, { random } from '../../fixtures/F54-huge-css/huge.css.mjs';

const count = (text, pattern) => text.match(pattern)?.length ?? 0;

describe('the generated style sheet of F54', () => {
  const lines = css.split('\n');

  it('has 20 000 style rules, one on a line, and closes every block', () => {
    const isRule = (line) => /^[^@{}][^{}]*\{[^{}]*\}$/.test(line);
    expect(lines.filter(isRule)).toHaveLength(20_000);
    const others = lines.filter((line) => !isRule(line));
    const [opened, closed] = [
      others.filter((line) => line.endsWith('{')),
      others.filter((line) => line === '}'),
    ];
    expect(opened.length).toBeGreaterThan(500);
    expect(closed).toHaveLength(opened.length);
    expect(others).toHaveLength(opened.length + closed.length);
  });

  it('mixes definitions, uses and rules without a colour in every part', () => {
    for (let from = 0; from < lines.length; from += 1000) {
      const part = lines.slice(from, from + 1000);
      const text = part.join('\n');
      expect(count(text, /[{;]--[\w-]+:/g)).toBeGreaterThan(200);
      expect(count(text, /var\(--/g)).toBeGreaterThan(500);
      expect(part.filter((line) => !/color|shadow|outline|#/i.test(line)).length).toBeGreaterThan(
        300,
      );
    }
  });

  it('is the same every time', () => {
    const [a, b, c] = [random(5), random(5), random(6)];
    const first = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(first);
    expect(Array.from({ length: 5 }, c)).not.toEqual(first);
    expect(first.every((n) => n >= 0 && n < 1)).toBe(true);
  });
});
