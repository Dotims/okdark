// A quick hash that tells two versions of a text apart. It keeps no secret: whoever wants to can
// make two texts with the same one.

export type Hash = { add(text: string): void; toString(): string };

export function newHash(): Hash {
  let a = 0x811c9dc5;
  let b = 0x41c6ce57;
  let length = 0;
  return {
    add(text) {
      length += text.length;
      // every step can be undone, so a text with one other character never ends in the same number
      for (let i = 0; i < text.length; i += 2) {
        const code = text.charCodeAt(i) | (text.charCodeAt(i + 1) << 16);
        a = Math.imul(a ^ code, 0x9e3779b1);
        b = Math.imul(b ^ code, 0x5f356495);
        b ^= b >>> 15;
      }
    },
    toString: () => [length, a >>> 0, b >>> 0].map((n) => n.toString(36)).join('.'),
  };
}

export function hashOf(text: string): string {
  const hash = newHash();
  hash.add(text);
  return String(hash);
}
