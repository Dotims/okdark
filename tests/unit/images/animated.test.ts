import fs from 'node:fs';
import { expect, it } from 'vitest';
import { isAnimated } from '../../../src/core/images/animated.ts';

const bytes = (...parts: (string | readonly number[])[]) =>
  Uint8Array.from(
    parts.flatMap((part) =>
      typeof part === 'string' ? [...part].map((char) => char.charCodeAt(0)) : [...part],
    ),
  );
/** Logical screen of 1 by 1 pixels without a colour table. */
const GIF = ['GIF89a', [1, 0, 1, 0, 0, 0, 0]] as const;
const FRAME = [0x21, 0xf9, 4, 0, 0, 0, 0, 0];
const chunk = (name: string, length = 0) => [
  ...[0, 0, 0, length],
  ...[...name].map((char) => char.charCodeAt(0)),
  ...new Array<number>(length + 4).fill(0),
];
const PNG = [0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10];
const webp = (flags: number) => bytes('RIFF', [0, 0, 0, 0], 'WEBPVP8X', [10, 0, 0, 0, flags, 0, 0]);

it.each([
  ['a GIF with one frame', bytes(...GIF, FRAME), false],
  ['a GIF with two frames', bytes(...GIF, FRAME, FRAME), true],
  ['a PNG', bytes(PNG, chunk('IHDR', 13), chunk('IDAT', 9)), false],
  ['an animated PNG', bytes(PNG, chunk('IHDR', 13), chunk('acTL', 8), chunk('IDAT', 9)), true],
  ['a PNG that says so in its pixels', bytes(PNG, chunk('IDAT', 9), chunk('acTL', 8)), false],
  ['a WebP', webp(0x10), false],
  ['an animated WebP', webp(0x12), true],
  ['an AVIF', bytes([0, 0, 0, 28], 'ftypavif'), false],
  ['an animated AVIF', bytes([0, 0, 0, 28], 'ftypavis'), true],
  ['a cut file', bytes(PNG.slice(0, 5)), false],
  ['nothing', bytes(), false],
])('%s', (_name, file, expected) => expect(isAnimated(file)).toBe(expected));

it('a real picture is not', () => {
  const file = fs.readFileSync('tests/fixtures/F61-dark-ink/wordmark.png');
  expect(isAnimated(file)).toBe(false);
});
