import { contrast, over, type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { real } from './form.ts';
import type { AuditReply } from './messages.ts';
import { isOurs, ownSheet } from './own.ts';
import { freshStyle, isVisible, STILL } from './style.ts';

// "Check this page": how well the text in view can be read, with our colours and without them.
// A script of its own that the popup starts, so the engine does not carry it into every page.

const WORSE_BY = 0.05;

type Page = {
  roots: (Document | ShadowRoot)[];
  /** The slot of an element: assignedSlot does not name one in a closed root. */
  slots: Map<Element, Element>;
};

function readPage(): Page {
  const roots: Page['roots'] = [document];
  const slots: Page['slots'] = new Map();
  // grows while it is walked: a root can hold other hosts
  for (const root of roots) {
    for (const element of root.querySelectorAll('*')) {
      if (element instanceof HTMLSlotElement) {
        for (const node of element.assignedElements()) slots.set(node, element);
      }
      if (!(element instanceof HTMLElement)) continue;
      const shadow = real(element).shadowRoot ?? chrome.dom.openOrClosedShadowRoot(element);
      if (shadow) roots.push(shadow as ShadowRoot);
    }
  }
  return { roots, slots };
}

function isInView(element: Element): boolean {
  if (!isVisible(element, { visibilityProperty: true, opacityProperty: true })) return false;
  const { top, right, bottom, left, width, height } = real(element).getBoundingClientRect();
  // a text for screen readers only is 1 pixel large
  if (width <= 1 || height <= 1) return false;
  return bottom > 0 && right > 0 && top < innerHeight && left < innerWidth;
}

/** Elements in view that hold text themselves. */
function textsInView({ roots }: Page): Element[] {
  const owners = new Set<Element>();
  for (const root of roots) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { data, parentElement } = walker.currentNode as Text;
      if (parentElement && data.trim()) owners.add(parentElement);
    }
  }
  return [...owners].filter(isInView);
}

/** Contrast of a text to what is behind it, or null when that is a picture. */
function contrastOf(element: Element, { slots }: Page, canvas: Rgb): number | null {
  const layers: Color[] = [];
  let at: Element | null = element;
  while (at) {
    const { backgroundColor, backgroundImage } = getComputedStyle(at);
    if (backgroundImage !== 'none') return null;
    const found = parseColor(backgroundColor);
    if (found?.[3]) layers.push(found);
    if (found?.[3] === 1) break;
    const { parentElement, parentNode } = real(at) as Element;
    const host = parentNode instanceof ShadowRoot ? parentNode.host : null;
    at = slots.get(at) ?? parentElement ?? host;
  }
  const ground = layers.reduceRight((under, layer) => over(layer, under), canvas);
  const style = getComputedStyle(element);
  const isSvg = element instanceof SVGElement;
  const ink = parseColor(isSvg ? style.fill : style.webkitTextFillColor) ?? parseColor(style.color);
  return ink && contrast(over(ink, ground), ground);
}

/** Nothing is painted in between: all of it happens in one task. */
export function audit(): AuditReply {
  const page = readPage();
  const { roots } = page;
  const lists = roots.map((root) => Array.from(root.adoptedStyleSheets));
  const still = ownSheet(STILL);
  const adopt = (keep: (sheet: CSSStyleSheet) => boolean, more: CSSStyleSheet[]) => {
    roots.forEach((root, i) => {
      root.adoptedStyleSheets = [...lists[i]!.filter(keep), ...more];
    });
  };
  const measure = (texts: Element[]) => {
    freshStyle();
    const canvas = parseColor(getComputedStyle(document.documentElement).caretColor);
    const ground: Rgb = canvas ? rgbOf(canvas) : [255, 255, 255];
    return texts.map((element) => contrastOf(element, page, ground));
  };

  const reply: AuditReply = { samples: 0, below3: 0, worse: 0 };
  try {
    adopt(() => true, [still]);
    freshStyle();
    const texts = textsInView(page);
    const now = measure(texts);
    adopt((sheet) => !isOurs(sheet), [still]);
    const before = measure(texts);
    now.forEach((value, i) => {
      if (value === null) return;
      reply.samples++;
      if (value < 3) reply.below3++;
      if (value < Math.min(before[i] ?? 0, 4.5) - WORSE_BY) reply.worse++;
    });
  } finally {
    adopt(() => true, [still]);
    // applied in every root while transitions are off, so nothing animates back
    freshStyle();
    adopt(() => true, []);
  }
  return reply;
}
