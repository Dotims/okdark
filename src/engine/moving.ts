import type { StyleBlock } from '../core/rewrite/types.ts';
import { currentRender, currentVersion } from './sheets.ts';
import { camel } from './style.ts';

// In a page where every new rule has everything styled again (docs/PITFALLS.md P163), an element
// whose style="" gets one colour after another has its colours from an animation of ours: that
// stands above style="", and no sheet changes.

/** So many texts of an element get a rule before it counts as moving. */
const MANY = 2;

/** How many rules the texts of an element have made. */
const counts = new WeakMap<Element, number>();
type Carried = { animation: Animation; template: string };
const carried = new Map<Element, Carried>();
let version = -1;

export const noteRule = (element: Element) => counts.set(element, (counts.get(element) ?? 0) + 1);

/** An animation is weaker than !important, and pictures are looked for in rules: these need one. */
export const isMoving = (element: Element, text: string) =>
  (counts.get(element) ?? 0) >= MANY && !/!\s*important|url\(|image-set/i.test(text);

type Read = (css: string) => StyleBlock;
function keyframesOf(template: string, read: Read): PropertyIndexedKeyframes {
  const style = read(currentRender()(template));
  const pairs = Array.from(style, (name) => [
    name.startsWith('--') ? name : camel(name),
    [style.getPropertyValue(name)],
  ]);
  return Object.fromEntries(pairs) as PropertyIndexedKeyframes;
}

/** Gives an element the declarations for its style="". `read`: the parser. */
export function carry(element: Element, template: string, read: Read) {
  const frames = keyframesOf(template, read);
  let animation = carried.get(element)?.animation;
  if (animation?.playState === 'finished')
    (animation.effect as KeyframeEffect).setKeyframes(frames);
  // it ends at once: a page that waits for all animations does not wait for it, but can cancel it
  else animation = element.animate(frames, { duration: 0, fill: 'forwards' });
  carried.set(element, { animation, template });
}

export function letGo(element: Element) {
  carried.get(element)?.animation.cancel();
  carried.delete(element);
}

/** Forgets the ones that have left the page, or have lost their style="" outside of it. */
export function letGoOfLost() {
  for (const element of carried.keys()) {
    if (!document.contains(element) || !element.hasAttribute('style')) letGo(element);
  }
}

export function letGoOfAll() {
  for (const element of carried.keys()) letGo(element);
}

/** Writes them anew when the settings have changed. */
export function carryAgain(read: Read) {
  if (version === currentVersion()) return;
  version = currentVersion();
  for (const [element, { template }] of carried) carry(element, template, read);
}
