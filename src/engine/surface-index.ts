import { isSurface, type SurfaceIndex } from '../core/rewrite/lines.ts';
import { splitTop } from '../core/rewrite/tokens.ts';

/** Every query of the list is for print (R29). */
export const isPrintOnly = (media: string) =>
  media.split(',').every((query) => /^\s*(?:only\s+)?print\b/i.test(query));

/** Which background a style sheet gives to a selector (docs/REWRITE-RULES.md R48). */
export function surfaceIndex(rules: Iterable<CSSRule>, index: SurfaceIndex = new Map()) {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule) {
      const value = rule.style.getPropertyValue('background-color');
      if (!value || !isSurface(value)) continue;
      for (const selector of splitTop(rule.selectorText, ',')) index.set(selector, value);
    } else if (rule instanceof CSSMediaRule) {
      // a feature query can stop matching: its rules do not define a surface
      const media = rule.media.mediaText;
      if (!media.includes('(') && !isPrintOnly(media)) surfaceIndex(rule.cssRules, index);
    } else if (rule instanceof CSSSupportsRule || rule instanceof CSSLayerBlockRule) {
      surfaceIndex(rule.cssRules, index);
    }
  }
  return index;
}
