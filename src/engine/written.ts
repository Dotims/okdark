import { parseColor } from '../core/color/parse.ts';
import { real } from './form.ts';
import { isVisible } from './style.ts';

// Which pictures of a page have text on them (docs/RUNTIME.md section 15).

/** Text is looked for in so many elements around a picture, in so many pieces in each of them. */
const MAX_LEVELS = 5;
const MAX_TEXTS = 40;

/** More than an icon or a small preview. */
export function isLarge(element: Element): boolean {
  if (!isVisible(element)) return false;
  const { width, height } = real(element).getBoundingClientRect();
  return width >= 200 && height >= 80;
}

/** The colour of text that is light now and was dark. White is not one of them. */
export function isLifted(color: string): boolean {
  const [lightness = 1] = parseColor(color) ?? [];
  return lightness > 0.7 && lightness < 0.94;
}

function hasGround(element: Element): boolean {
  const { backgroundColor, backgroundImage } = getComputedStyle(element);
  return backgroundImage !== 'none' || (parseColor(backgroundColor)?.[3] ?? 0) > 0.5;
}

/**
 * Is there text on a picture that does not contain it, with nothing between them, that was dark on
 * the page? Whoever writes in a dark colour on a picture does it where the picture is light.
 */
export function isWrittenOn(picture: Element): boolean {
  const { left, right, top, bottom } = picture.getBoundingClientRect();
  const isOn = (text: Element, around: Node) => {
    const box = real(text).getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    if (x <= left || x >= right || y <= top || y >= bottom || !isVisible(text)) return false;
    if (!isLifted(getComputedStyle(text).color)) return false;
    for (let at = text; at !== around; at = real(at).parentElement!) {
      if (hasGround(at)) return false;
    }
    return true;
  };
  let around = picture.parentNode;
  for (let i = 0; around && i < MAX_LEVELS; i++, around = real(around).parentNode) {
    const texts = document.createTreeWalker(around, NodeFilter.SHOW_TEXT);
    for (let n = 0; n < MAX_TEXTS && texts.nextNode();) {
      const { data, parentElement } = texts.currentNode as Text;
      if (!parentElement || !data.trim()) continue;
      n++;
      if (isOn(parentElement, around)) return true;
    }
  }
  return false;
}
