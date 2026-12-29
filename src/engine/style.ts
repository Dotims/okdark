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
