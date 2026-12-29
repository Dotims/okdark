// Questions that the world of the page has to answer first: the hook script listens. What a script
// of the extension makes the browser load is not checked against the policy of the page.

import { real } from './form.ts';
import { ownSheet } from './own.ts';

const ASK = 'okdark:style';

const NO_MOVES = '*,*::before,*::after{transition:none!important}';
/** Without it a computed value is the start of a transition (P31). caret-color shows the canvas. */
export const STILL = `${NO_MOVES}
:root{caret-color:canvas!important}`;

/** Gives a root its sheets without a transition into the new colours. */
export function adoptStill(node: Document | ShadowRoot, sheets: CSSStyleSheet[]) {
  node.adoptedStyleSheets = [...sheets, ownSheet(NO_MOVES)];
  freshStyle();
  node.adoptedStyleSheets = sheets;
}

/**
 * Has the browser bring all styles up to date, and load what they need for the first time. To be
 * called before the engine asks for a style. What `content-visibility` skips is not brought up to
 * date, so nothing in there may be asked for.
 */
export function freshStyle() {
  document.dispatchEvent(new Event(ASK));
  // costs nothing now, and stands in for a hook script that is not there
  void getComputedStyle(document.documentElement).color;
}

/** The name of a property as script has it. */
export const camel = (name: string) =>
  name.replace(/-(.)/g, (_, letter: string) => letter.toUpperCase());

/** Where a running transition goes: the property as a style has it, and the last value. */
function endOf(one: Animation): { name: string; end: string } | null {
  if (!(one instanceof CSSTransition)) return null;
  const name = camel(one.transitionProperty);
  const end = (one.effect as KeyframeEffect | null)?.getKeyframes().at(-1)?.[name];
  return typeof end === 'string' ? { name, end } : null;
}

/** Where a running transition ends, or the value as it is. */
export function settled(element: Element, property: 'color' | 'backgroundColor'): string {
  const ends = element.getAnimations().map(endOf);
  return ends.find((one) => one?.name === property)?.end ?? getComputedStyle(element)[property];
}

type Fade = { part: string | null; name: string; end: string };
/** The colours that are moving now, by element. */
let fades = new Map<Element, Fade[]>();

/** Finds them, for styleOf(). They are the ones of this moment: without roots all are forgotten. */
export function readFades(roots: (Document | ShadowRoot)[]) {
  fades = new Map();
  for (const one of roots.flatMap((root) => root.getAnimations())) {
    const fade = endOf(one);
    if (!fade || !/(?:color|fill|stroke|shadow)$/i.test(fade.name)) continue;
    const { target, pseudoElement: part } = one.effect as KeyframeEffect;
    if (target) fades.set(target, [...(fades.get(target) ?? []), { ...fade, part }]);
  }
}

/**
 * The style of an element with the colours that it has when nothing moves any more. Our own sheets
 * set off every transition of a page, and a look comes at the start of it.
 */
export function styleOf(element: Element, part: string | null = null): CSSStyleDeclaration {
  const style = getComputedStyle(element, part);
  if (!fades.size) return style;
  const own = new Map<string, string>();
  /** The text colours around it as they are, and as they will be: it can have one of them. */
  const around = new Map<string, string>();
  for (let at: Element | null = element; at; at = parentOf(at)) {
    for (const { part: of, name, end } of fades.get(at) ?? []) {
      const isOwn = at === element && of === part;
      if (isOwn) own.set(name, end);
      if (!/^(?:color|fill|stroke)$/.test(name) || (of && !isOwn)) continue;
      const now = getComputedStyle(at, of)[name as 'color'];
      if (!around.has(now)) around.set(now, end);
    }
  }
  if (!own.size && !around.size) return style;
  const read = (name: string, value: string) =>
    own.get(name) ?? (name === 'backgroundColor' ? value : (around.get(value) ?? value));
  return new Proxy(style, {
    get(_, name: string) {
      if (name === 'getPropertyValue')
        return (name: string) => read(camel(name), style.getPropertyValue(name));
      const value: unknown = Reflect.get(style, name, style);
      return typeof value === 'string' ? read(name, value) : value;
    },
  });
}

const PATIENCE = 1000;

/** Does the policy of the page allow a picture with this address? */
export const isAllowed = (address: string): Promise<boolean> =>
  new Promise((tell) => {
    document.addEventListener('okdark:load', () => tell(true), { once: true });
    document.addEventListener('okdark:error', () => tell(false), { once: true });
    setTimeout(() => tell(false), PATIENCE);
    document.dispatchEvent(new CustomEvent(ASK, { detail: address }));
  });

/** Is an element shown, as far as that can be said without a layout of what is skipped? */
export const isVisible = (element: Element, more: CheckVisibilityOptions = {}) =>
  real(element).checkVisibility({ contentVisibilityAuto: true, ...more });

/** What an element is laid out in: its slot, its parent, or the host of its shadow root. */
export function parentOf(element: Element): Element | null {
  const { assignedSlot, parentElement, parentNode } = real(element);
  return assignedSlot ?? parentElement ?? (parentNode as Partial<ShadowRoot> | null)?.host ?? null;
}

/** Has an element a box in it that only the browser knows, and that can be skipped? */
function hasHiddenBox(element: Element): boolean {
  if (element instanceof HTMLDetailsElement) return !element.open;
  if (!(element instanceof HTMLElement) || real(element).shadowRoot) return false;
  return !!chrome.dom.openOrClosedShadowRoot(element);
}

/** Is an element in a part of the page that `content-visibility` skips? It may not be asked then. */
export function isSkipped(element: Element): boolean {
  let at: Element | null = element;
  while (at && !isVisible(at)) at = parentOf(at);
  if (!at || at === element) return false;
  return getComputedStyle(at).contentVisibility !== 'visible' || hasHiddenBox(at);
}
