import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sizeOf } from '../../../src/core/images/size.ts';

const bytesOf = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
/** Puts parts one after another: text, or bytes. */
const join = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((part) => [...(typeof part === 'string' ? bytesOf(part) : part)]));
const zeros = (count: number) => Array<number>(count).fill(0);

describe('sizeOf', () => {
  it('reads the header of a PNG file', () => {
    const file = fs.readFileSync('tests/fixtures/F61-dark-ink/wordmark.png');
    const { width, height } = sizeOf(file)!;
    expect(width).toBe(file.readUInt32BE(16));
    expect(height).toBe(file.readUInt32BE(20));
    expect(width).toBeGreaterThan(10);
  });

  it('GIF', () => {
    expect(sizeOf(join('GIF89a', [0x2c, 0x01, 0x64, 0x00], zeros(30)))).toEqual({
      width: 300,
      height: 100,
    });
  });

  it('JPEG: the frame header stands behind other segments', () => {
    const app = [0xff, 0xe0, 0x00, 0x10, ...zeros(14)];
    const table = [0xff, 0xc4, 0x00, 0x04, 0x00, 0x00];
    const frame = [0xff, 0xff, 0xc2, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x02, 0x58, ...zeros(10)];
    expect(sizeOf(join([0xff, 0xd8], app, table, frame))).toEqual({ width: 600, height: 300 });
    expect(sizeOf(join([0xff, 0xd8], app, zeros(20)))).toBeNull();
    expect(sizeOf(join([0xff, 0xd8], app, table))).toBeNull();
  });

  it('WebP: all three kinds', () => {
    const webp = (kind: string, rest: number[]) =>
      sizeOf(join('RIFF', zeros(4), 'WEBP', kind, zeros(4), rest));
    const lossy = [0, 0, 0, 0x9d, 0x01, 0x2a, 0x2c, 0x41, 0x64, 0x80];
    expect(webp('VP8 ', lossy)).toEqual({ width: 300, height: 100 });
    // 300 - 1 in 14 bits, then 100 - 1 in 14 bits
    const bits = 299 | (99 << 14);
    const lossless = [0x2f, bits & 255, (bits >> 8) & 255, (bits >> 16) & 255, bits >>> 24];
    expect(webp('VP8L', [...lossless, ...zeros(5)])).toEqual({ width: 300, height: 100 });
    expect(webp('VP8X', [...zeros(4), 0x2b, 0x01, 0, 0x63, 0, 0])).toEqual({
      width: 300,
      height: 100,
    });
    expect(webp('ABCD', zeros(10))).toBeNull();
  });

  it('AVIF: the largest picture in the file', () => {
    const box = (width: number, height: number) => [
      ...bytesOf('ispe'),
      ...zeros(4),
      ...[width, height].flatMap((n) => [n >>> 24, (n >> 16) & 255, (n >> 8) & 255, n & 255]),
    ];
    const file = join(zeros(4), 'ftypavif', zeros(8), box(64, 64), zeros(4), box(70_000, 900));
    expect(sizeOf(join([...file], zeros(20)))).toEqual({ width: 70_000, height: 900 });
    expect(sizeOf(join(zeros(4), 'ftypavif', zeros(40)))).toBeNull();
  });

  it('knows no other kind of file, and none that ends too early', () => {
    expect(sizeOf(join('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sizeOf(join('BM', zeros(60)))).toBeNull();
    expect(sizeOf(join([0x89], 'PNG', zeros(8)))).toBeNull();
    expect(sizeOf(new Uint8Array(0))).toBeNull();
  });
});
