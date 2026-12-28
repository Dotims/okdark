import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sizeOf } from '../../../src/core/images/size.ts';

const FILES = 'tests/unit/images/files';
const bytesOf = (text: string) => Array.from(text, (c) => c.charCodeAt(0));
type Part = string | number[];
/** Puts parts one after another: text, or bytes. */
const join = (...parts: Part[]) =>
  new Uint8Array(parts.flatMap((part) => (typeof part === 'string' ? bytesOf(part) : part)));
const zeros = (count: number) => Array<number>(count).fill(0);
const word = (n: number) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255];
const short = (n: number) => [n >> 8, n & 255];
const little = (n: number) => [n & 255, n >> 8];

describe('sizeOf', () => {
  it.each(fs.readdirSync(FILES))('reads a file as a program has written it: %s', (name) => {
    expect(sizeOf(fs.readFileSync(`${FILES}/${name}`))).toEqual({ width: 37, height: 23 });
  });

  describe('GIF', () => {
    const screen = ['GIF89a', little(300), little(100)];
    const frame = (width: number, height: number) => [
      ...[0x2c, ...zeros(4), ...little(width), ...little(height)],
      ...zeros(30),
    ];

    it('has colours and extensions before the first frame', () => {
      const colours = [0x81, 0, 0, ...zeros(12)];
      const extension = [0x21, 0xf9, 4, 0, 0, 0, 0, 0];
      const note = [0x21, 0xfe, 3, 0x2c, 0x2c, 0x2c, 2, 0x2c, 0x2c, 0];
      const file = join(...screen, colours, extension, note, frame(300, 100));
      expect(sizeOf(file)).toEqual({ width: 300, height: 100 });
    });

    it('is as large as its first frame when that one is larger', () => {
      const file = join('GIF89a', little(1), little(1), [0, 0, 0], frame(60_000, 50_000));
      expect(sizeOf(file)).toEqual({ width: 60_000, height: 50_000 });
      expect(sizeOf(join(...screen, [0, 0, 0], frame(10, 10)))).toEqual({
        width: 300,
        height: 100,
      });
    });

    it('is not known without a frame', () => {
      expect(sizeOf(join(...screen, [0, 0, 0], zeros(30)))).toBeNull();
      expect(sizeOf(join(...screen, [0, 0, 0], [0x21, 0xfe, 255], zeros(30)))).toBeNull();
    });
  });

  describe('JPEG', () => {
    const note = [0xff, 0xe0, ...short(16), ...zeros(14)];
    const table = [0xff, 0xc4, ...short(4), 0, 0];
    const frame = (width: number, height: number) => [
      ...[0xff, 0xc2, ...short(17), 8, ...short(height), ...short(width)],
      ...zeros(10),
    ];
    const jpeg = (...parts: Part[]) => sizeOf(join([0xff, 0xd8], ...parts));

    it('has other segments before the frame, and padding', () => {
      expect(jpeg(note, table, [0xff], frame(600, 300))).toEqual({ width: 600, height: 300 });
      expect(jpeg(note, zeros(30))).toBeNull();
      expect(jpeg(note, table, zeros(9))).toBeNull();
    });

    it('hides no second frame from us', () => {
      const small = frame(10, 10);
      // a program that skips what it does not know would read the length elsewhere
      for (const marker of [0x01, 0xd0, 0xd7, 0xd8, 0xd9, 0xda, 0x00, 0xf0]) {
        const odd = [0xff, marker, ...short(2 + small.length)];
        expect(jpeg(note, odd, small, frame(60_000, 60_000)), String(marker)).toBeNull();
      }
      expect(jpeg([0xff, 0xe0, 0, 1], small)).toBeNull();
      expect(jpeg(note, [0], small)).toBeNull();
    });
  });

  it('WebP: a kind that is not known has no size', () => {
    expect(sizeOf(join('RIFF', zeros(4), 'WEBP', 'ABCD', zeros(20)))).toBeNull();
    expect(sizeOf(join('RIFF', zeros(4), 'WAVE', 'VP8X', zeros(20)))).toBeNull();
  });

  describe('AVIF', () => {
    const box = (type: string, ...parts: Part[]) => {
      const inside = [...join(...parts)];
      return [...word(8 + inside.length), ...bytesOf(type), ...inside];
    };
    const size = (width: number, height: number) =>
      box('ispe', zeros(4), word(width), word(height));
    const kind = box('ftyp', 'avif', zeros(8));
    const meta = (...sizes: Part[]) =>
      box('meta', zeros(4), box('hdlr', zeros(24)), box('iprp', box('ipco', ...sizes)));

    it('is as large as the largest picture in it', () => {
      const file = join(kind, meta(size(64, 64), box('pixi', zeros(8)), size(70_000, 900)));
      expect(sizeOf(file)).toEqual({ width: 70_000, height: 900 });
    });

    it('is found behind other boxes, and only where it belongs', () => {
      const far = box('free', zeros(5000));
      const bait = box('free', size(10, 10));
      expect(sizeOf(join(kind, bait, far, meta(size(9000, 9000))))).toEqual({
        width: 9000,
        height: 9000,
      });
      expect(sizeOf(join(kind, bait, zeros(8)))).toBeNull();
      expect(sizeOf(join(kind, box('meta', zeros(4), size(10, 10))))).toBeNull();
    });

    it('is not known when its boxes are not in order', () => {
      expect(sizeOf(join(kind, meta(size(10, 10)), meta(size(9000, 9000))))).toBeNull();
      expect(sizeOf(join(kind, meta(box('ispe', zeros(6)))))).toBeNull();
      expect(sizeOf(join(kind, meta(size(10, 10)), [0, 0, 1, 0], 'mdat'))).toBeNull();
      expect(sizeOf(join(kind, meta(size(10, 10)), word(1), 'mdat', zeros(8)))).toBeNull();
      // 0: the last box goes to the end of the file
      expect(sizeOf(join(kind, meta(size(10, 10)), word(0), 'mdat', zeros(8)))).toEqual({
        width: 10,
        height: 10,
      });
    });
  });

  it('knows no other kind of file, and none that ends too early', () => {
    expect(sizeOf(join('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sizeOf(join('BM', zeros(60)))).toBeNull();
    expect(sizeOf(join([0x89], 'PNG\r\n\x1a\n', zeros(4)))).toBeNull();
    expect(sizeOf(join([0x89], 'PNG\r\n\x1a\n', word(13), 'IDAT', zeros(20)))).toBeNull();
    expect(sizeOf(new Uint8Array(0))).toBeNull();
  });
});
