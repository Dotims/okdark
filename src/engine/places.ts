import { attribute } from './attributes.ts';
import { real } from './form.ts';
import { type Ground, isIn } from './grounds.ts';

// Selectors for an element and the ones like it on the same ground (docs/RUNTIME.md section 16).

const MAX_CLASSES = 2000;

/** The elements with the same name and the same classes, or null. */
export function exactly(element: Element): string | null {
  const plain = real(element);
  const names = plain.getAttribute('class');
  const own = names === null ? ':not([class])' : attribute('class', names);
  return own && own.length <= MAX_CLASSES ? CSS.escape(plain.localName) + own : null;
}

/** Names and classes of the elements that loosely() was asked for: without one of them it fits no more. */
export const loose = new Set<string>();
const MAX_LOOSE = 5000;
export const nameWith = (element: Element, names: string | null) =>
  `${real(element).localName} ${names}`;

/** The elements with the same name and at least the same classes: more can come and go. */
export function loosely(element: Element): string {
  const { localName, classList } = real(element);
  if (loose.size > MAX_LOOSE) loose.clear();
  if (classList.length) loose.add(nameWith(element, real(element).getAttribute('class')));
  return [localName, ...Array.from(classList).slice(0, 8)]
    .map((name) => CSS.escape(name))
    .join('.');
}

/** So many steps up are named in a selector. */
const MAX_STEPS = 4;

/**
 * A selector for an element, from the next one up that has a class or an id. `top`: a container
 * that has the selector `named` and is not left.
 */
export function pathTo(element: Element, last: string, top: Element | null = null, named = '') {
  const parts = [last];
  let at = real(element).parentElement;
  let isNamed = false;
  while (at && at !== top && !isNamed && parts.length <= MAX_STEPS) {
    // there is only one, and its classes come and go
    if (at === document.body) return ['body', ...parts].join('>');
    const { classList, id, parentElement } = real(at);
    const name = id && !classList.length ? `#${CSS.escape(id)}` : '';
    parts.unshift(loosely(at) + name);
    isNamed = !!name || classList.length > 0;
    at = parentElement;
  }
  return `${named}${!top ? '' : at === top ? '>' : ' '}${parts.join('>')}`;
}

/** The elements like one that has a class or an id, or that are in the same place as it. */
function placeOf(element: Element): string {
  if (element === document.body) return 'body';
  const { classList, id } = real(element);
  if (classList.length) return loosely(element);
  const own = loosely(element);
  return id ? `${own}#${CSS.escape(id)}` : pathTo(element, own);
}

/** Does a small part stay where it is while the page is scrolled? It comes to lie on everything. */
const isAfloat = (part: Element) =>
  /fixed|sticky/.test(getComputedStyle(part).position) &&
  real(part).getBoundingClientRect().width < innerWidth / 2;

/** Says that the classes of a part count. `isGround`: only as far as they give it a colour. */
type Watch = (part: Element, isGround?: boolean) => void;

/** The elements like this one on the same ground, or null. `last`: a selector for them alone. */
export function onGround(
  element: Element,
  { element: ground }: Ground,
  watch: Watch,
  last = loosely(element),
): string | null {
  if (!ground) return null;
  if (isIn(element, ground)) {
    watch(ground, true);
    return pathTo(element, last, ground, placeOf(ground));
  }
  if (real(ground).getRootNode() !== real(element).getRootNode()) {
    watch(ground, true);
    return pathTo(element, exactly(element)!);
  }
  // it lies on something else as long as the part of the page that it is in has these classes
  let part = element;
  let around = element.parentElement;
  while (around && !isIn(ground, around)) [part, around] = [around, real(around).parentElement];
  const exact = exactly(part);
  if (!around || !exact || isAfloat(part)) return null;
  watch(part);
  const place = `${placeOf(around)}>${exact}`;
  return part === element ? place : pathTo(element, last, part, place);
}
