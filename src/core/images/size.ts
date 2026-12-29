type Size = { width: number; height: number };

const text = (view: DataView, at: number, length: number) =>
  String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at, length));
const larger = (a: Size | null, b: Size) => (a && a.width * a.height > b.width * b.height ? a : b);

/** The frame header of a JPEG file. Only tables and notes of an application come before it. */
function sizeOfJpeg(view: DataView): Size | null {
  for (let i = 2; i + 9 < view.byteLength;) {
    if (view.getUint8(i) !== 0xff) return null;
    const marker = view.getUint8(i + 1);
    // padding
    if (marker === 0xff) {
      i++;
      continue;
    }
    const isTable = marker === 0xc4 || marker === 0xcc || (marker >= 0xdb && marker <= 0xdd);
    const isNote = marker === 0xfe || (marker >= 0xe0 && marker <= 0xef);
    if (isTable || isNote) {
      const length = view.getUint16(i + 2);
      if (length < 2) return null;
      i += 2 + length;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc8;
    return isFrame ? { height: view.getUint16(i + 5), width: view.getUint16(i + 7) } : null;
  }
  return null;
}

/** A frame can be larger than the picture says it is: the first one counts as well. */
function sizeOfGif(view: DataView): Size | null {
  const flags = view.getUint8(10);
  const screen = { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  // the colours, then blocks: extensions made of parts with their length in front, or a frame
  for (let i = 13 + (flags & 128 ? 3 << ((flags & 7) + 1) : 0); i + 10 < view.byteLength;) {
    if (view.getUint8(i) === 0x2c) {
      const [left, top, width, height] = [1, 3, 5, 7].map((at) => view.getUint16(i + at, true));
      return larger(screen, { width: left! + width!, height: top! + height! });
    }
    if (view.getUint8(i) !== 0x21) return null;
    i += 2;
    while (i < view.byteLength && view.getUint8(i)) i += 1 + view.getUint8(i);
    i++;
  }
  return null;
}

function sizeOfWebp(view: DataView, kind: string): Size | null {
  const three = (at: number) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16);
  if (kind === 'VP8X') return { width: three(24) + 1, height: three(27) + 1 };
  if (kind === 'VP8 ') {
    return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
  }
  if (kind !== 'VP8L') return null;
  const bits = view.getUint32(21, true);
  return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
}

type Box = [type: string, from: number, to: number];
/** The boxes that lie in a part of a file. Null when one of them does not fit in. */
function boxesOf(view: DataView, from: number, to: number): Box[] | null {
  const boxes: Box[] = [];
  for (let i = from; i < to;) {
    if (i + 8 > to) return null;
    const size = view.getUint32(i) || to - i;
    // 1: the size follows in 64 bits, for files that are larger than any we take
    if (size < 8 || i + size > to) return null;
    boxes.push([text(view, i + 4, 4), i + 8, i + size]);
    i += size;
  }
  return boxes;
}

/** The largest picture that an AVIF file says it has. */
function sizeOfAvif(view: DataView): Size | null {
  let boxes = boxesOf(view, 0, view.byteLength);
  // "meta" begins with 4 bytes of its own
  for (const [name, skip] of [
    ['meta', 4],
    ['iprp', 0],
    ['ipco', 0],
  ] as const) {
    const found = boxes?.filter(([type]) => type === name);
    if (found?.length !== 1) return null;
    boxes = boxesOf(view, found[0]![1] + skip, found[0]![2]);
  }
  let size: Size | null = null;
  for (const [type, from, to] of boxes ?? []) {
    if (type !== 'ispe') continue;
    if (to - from < 12) return null;
    size = larger(size, { width: view.getUint32(from + 4), height: view.getUint32(from + 8) });
  }
  return size;
}

/**
 * Width and height as the header of a file gives them: a small file can hold a picture that needs
 * gigabytes when it is decoded. Null for a file that is none of these formats, or not in order.
 */
export function sizeOf(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 30) return null;
  if (text(view, 0, 8) === '\x89PNG\r\n\x1a\n' && text(view, 12, 4) === 'IHDR') {
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (text(view, 0, 4) === 'GIF8') return sizeOfGif(view);
  if (view.getUint16(0) === 0xffd8) return sizeOfJpeg(view);
  if (text(view, 0, 4) === 'RIFF' && text(view, 8, 4) === 'WEBP') {
    return sizeOfWebp(view, text(view, 12, 4));
  }
  return text(view, 4, 4) === 'ftyp' ? sizeOfAvif(view) : null;
}
