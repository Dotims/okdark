type Size = { width: number; height: number };

const text = (bytes: Uint8Array, at: number, length: number) =>
  String.fromCharCode(...bytes.subarray(at, at + length));

/** The frame header of a JPEG file: every marker but a few has its length behind it. */
function sizeOfJpeg(view: DataView): Size | null {
  for (let i = 2; i + 9 < view.byteLength;) {
    if (view.getUint8(i) !== 0xff) return null;
    const marker = view.getUint8(i + 1);
    if (marker === 0xff) {
      i++;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) return { height: view.getUint16(i + 5), width: view.getUint16(i + 7) };
    i += 2 + view.getUint16(i + 2);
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

/** The largest picture that an AVIF file says it has. */
function sizeOfAvif(bytes: Uint8Array, view: DataView): Size | null {
  let found: Size | null = null;
  const end = Math.min(bytes.length - 16, 4096);
  for (let i = 4; i < end; i++) {
    if (bytes[i] !== 0x69 || text(bytes, i, 4) !== 'ispe') continue;
    const [width, height] = [view.getUint32(i + 8), view.getUint32(i + 12)];
    if (!found || width * height > found.width * found.height) found = { width, height };
  }
  return found;
}

/**
 * Width and height as the header of a file gives them: a small file can hold a picture that needs
 * gigabytes when it is decoded. Null for a file that is none of these formats.
 */
export function sizeOf(bytes: Uint8Array): Size | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 30) return null;
  if (text(bytes, 1, 3) === 'PNG') return { width: view.getUint32(16), height: view.getUint32(20) };
  if (text(bytes, 0, 4) === 'GIF8') {
    return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
  }
  if (view.getUint16(0) === 0xffd8) return sizeOfJpeg(view);
  if (text(bytes, 0, 4) === 'RIFF') return sizeOfWebp(view, text(bytes, 12, 4));
  if (text(bytes, 4, 4) === 'ftyp') return sizeOfAvif(bytes, view);
  return null;
}
