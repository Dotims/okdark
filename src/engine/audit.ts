import { oklchToBytes } from '../core/color/oklch.ts';
import { parseColor } from '../core/color/parse.ts';
import type { AuditReply } from './messages.ts';
import { isOurs, ownSheet } from './own.ts';

// "Check this page": how well the text in view can be read, with our colours and without them.
// A script of its own that the popup starts, so the engine does not carry it into every page.

type Rgb = [r: number, g: number, b: number];
type Layer = { rgb: Rgb; alpha: number };

/** Without it a computed value is the start of a transition (P31). caret-color shows the canvas. */
const STILL = `*,*::before,*::after{transition:none!important}
:root{caret-color:canvas!important}`;
const WORSE_BY = 0.05;

function layer(text: string): Layer | null {
  const color = parseColor(text);
  return color && { rgb: oklchToBytes([color[0], color[1], color[2]]), alpha: color[3] };
}

const over = ({ rgb, alpha }: Layer, under: Rgb): Rgb => [
  rgb[0] * alpha + under[0] * (1 - alpha),
  rgb[1] * alpha + under[1] * (1 - alpha),
  rgb[2] * alpha + under[2] * (1 - alpha),
];

const linear = (byte: number) =>
  byte <= 10.31475 ? byte / 3294.6 : ((byte / 255 + 0.055) / 1.055) ** 2.4;

const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

function contrast(one: Rgb, other: Rgb): number {
  const [a, b] = [luminance(one) + 0.05, luminance(other) + 0.05];
  return Math.max(a, b) / Math.min(a, b);
}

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
      const shadow = element.shadowRoot ?? chrome.dom.openOrClosedShadowRoot(element);
      if (shadow) roots.push(shadow as ShadowRoot);
    }
  }
  return { roots, slots };
}

function isInView(element: Element): boolean {
  const { top, right, bottom, left, width, height } = element.getBoundingClientRect();
  // a text for screen readers only is 1 pixel large
  if (width <= 1 || height <= 1) return false;
  if (bottom <= 0 || right <= 0 || top >= innerHeight || left >= innerWidth) return false;
  return element.checkVisibility({ visibilityProperty: true, opacityProperty: true });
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
  const layers: Layer[] = [];
  let at: Element | null = element;
  while (at) {
    const { backgroundColor, backgroundImage } = getComputedStyle(at);
    if (backgroundImage !== 'none') return null;
    const found = layer(backgroundColor);
    if (found?.alpha) layers.push(found);
    if (found?.alpha === 1) break;
    const { parentElement, parentNode } = at as Element;
    const host = parentNode instanceof ShadowRoot ? parentNode.host : null;
    at = slots.get(at) ?? parentElement ?? host;
  }
  const ground = layers.reduceRight((under, layer) => over(layer, under), canvas);
  const style = getComputedStyle(element);
  const isSvg = element instanceof SVGElement;
  const ink = layer(isSvg ? style.fill : style.webkitTextFillColor) ?? layer(style.color);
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
    const canvas = layer(getComputedStyle(document.documentElement).caretColor);
    return texts.map((element) => contrastOf(element, page, canvas?.rgb ?? [255, 255, 255]));
  };

  const reply: AuditReply = { samples: 0, below3: 0, worse: 0 };
  try {
    adopt(() => true, [still]);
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
    for (const { firstElementChild } of roots) {
      if (firstElementChild) void getComputedStyle(firstElementChild).color;
    }
    adopt(() => true, []);
  }
  return reply;
}
