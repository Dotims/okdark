import type { Judge } from '../core/rewrite/gate.ts';

/**
 * The browser's own parser as the judge of the output gate (docs/REWRITE-RULES.md R52). The text
 * sits between two marks in the value of one declaration. It is closed when both marks and the
 * rule after them are still there. A change to this file runs `pnpm test:gate`.
 */
export function makeJudge(): Judge {
  // the page cannot know the name, so it cannot write the marks
  const numbers = crypto.getRandomValues(new Uint32Array(3));
  const mark = `k${Array.from(numbers, (n) => n.toString(36)).join('')}`;
  const [first, last] = [`var(--${mark}a)`, `var(--${mark}b)`];
  const scratch = new CSSStyleSheet();
  return (text, strict) => {
    // a property that is not custom refuses a {} block next to other text
    const property = strict ? 'color' : `--${mark}`;
    try {
      scratch.replaceSync(`a{${property}:${first} ${text} ${last}}${mark}{}`);
      const [rule, next] = scratch.cssRules as unknown as CSSStyleRule[];
      if (scratch.cssRules.length !== 2 || next!.selectorText !== mark) return false;
      const value = rule!.style.getPropertyValue(property);
      return value.startsWith(first) && value.endsWith(last);
    } catch {
      return false;
    }
  };
}
