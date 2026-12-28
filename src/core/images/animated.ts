/** Does a file hold more than one picture? Only the first of them could be recoloured. */
export function isAnimated(bytes: Uint8Array): boolean {
  const has = (text: string, at: number) =>
    [...text].every((char, i) => bytes[at + i] === char.charCodeAt(0));
  if (has('GIF8', 0)) {
    let frames = 0;
    // every frame has a graphic control extension in front of it
    for (let i = 13; i < bytes.length; i++) if (has('\x21\xf9\x04', i)) frames++;
    return frames > 1;
  }
  if (has('PNG', 1)) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    // chunks: length, name, data, checksum. The one of an animation comes before the pixels
    for (let i = 8; i + 8 <= bytes.length && !has('IDAT', i + 4); i += 12 + view.getUint32(i)) {
      if (has('acTL', i + 4)) return true;
    }
    return false;
  }
  if (has('WEBPVP8X', 8)) return (bytes[20]! & 2) !== 0;
  return has('ftypavis', 4);
}
