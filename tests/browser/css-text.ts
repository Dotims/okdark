/** One `{}` block of CSS text. The body keeps the order of its declarations and inner blocks. */
type Block = { from: number; to: number; body: (string | Block)[] };

/** Splits CSS text into blocks. It knows strings, escapes, comments and brackets, nothing else. */
export function readBlocks(css: string): (string | Block)[] {
  const root: Block = { from: 0, to: css.length, body: [] };
  const open = [root];
  let start = 0;
  let depth = 0;
  for (let i = 0; i < css.length; i++) {
    const c = css[i]!;
    if (c === '\\') i++;
    else if (c === '"' || c === "'") {
      for (i++; i < css.length && css[i] !== c; i++) if (css[i] === '\\') i++;
    } else if (c === '/' && css[i + 1] === '*') i = css.indexOf('*/', i + 2) + 1;
    else if (c === '(' || c === '[') depth++;
    else if (c === ')' || c === ']') depth--;
    else if (depth === 0 && c === '{') {
      const block: Block = { from: start, to: 0, body: [] };
      open.at(-1)!.body.push(block);
      open.push(block);
      start = i + 1;
    } else if (depth === 0 && (c === '}' || c === ';')) {
      const text = css.slice(start, i).trim();
      if (text) open.at(-1)!.body.push(text);
      if (c === '}') open.pop()!.to = i + 1;
      start = i + 1;
    }
  }
  if (depth || open.length !== 1) throw new Error('the CSS text ends open');
  return root.body;
}

const propertyOf = (declaration: string) => declaration.slice(0, declaration.indexOf(':')).trim();

/** Rules and declarations of CSS text. A property written twice in a row of declarations counts once. */
export function countText(body: (string | Block)[], isTop = true) {
  let rules = 0;
  let declarations = 0;
  let row = new Set<string>();
  for (const item of body) {
    if (typeof item !== 'string') {
      const inner = countText(item.body, false);
      rules += 1 + inner.rules;
      declarations += inner.declarations;
      row = new Set();
    } else if (isTop) {
      rules++; // a statement such as @namespace
    } else if (!row.has(propertyOf(item))) {
      declarations++;
      row.add(propertyOf(item));
    }
  }
  return { rules, declarations };
}

/** Every declaration text, once. */
export function declarationsOf(body: (string | Block)[], isTop = true): Set<string> {
  const found = new Set<string>();
  for (const item of body) {
    if (typeof item !== 'string') declarationsOf(item.body, false).forEach((d) => found.add(d));
    else if (!isTop) found.add(item);
  }
  return found;
}
