import { contrast, over, type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { printColor } from '../core/color/roles.ts';
import { KEPT } from '../core/rewrite/filters.ts';
import type { Gate } from '../core/rewrite/gate.ts';
import { literalSlot } from '../core/template/slots.ts';
import { isCovering } from './curtain.ts';
import {
  colorsIn,
  type Form,
  isCover,
  MAX_AREA,
  type Picture,
  type Shape as Drawn,
  shapesIn,
  linesOf,
  STRONG,
} from './drawn.ts';
import type { Root } from './engine.ts';
import { real } from './form.ts';
import {
  above,
  boxOf,
  COLOR,
  forgetGrounds,
  type Ground,
  groundOf,
  isAsBefore,
  isDimmed,
  isJoined,
  isOnKept,
  isSeen,
  isSilent,
  isStill,
  isWithin,
  type Kind,
  type Memo,
  pageColorOf,
  paintOf,
  resumeLook,
  solid,
  startLook,
  walk,
} from './grounds.ts';
import { guard } from './guard.ts';
import { picturesShown, shownIn } from './images.ts';
import { ownSheet } from './own.ts';
import { exactly, loose, nameWith, onGround, pathTo } from './places.ts';
import { addRule, dropRule, sheetOf } from './rule-list.ts';
import { currentRender, currentVersion, work } from './sheets.ts';
import { freshStyle, isSkipped, isVisible, parentOf, readFades, styleOf } from './style.ts';
import { isLifted } from './written.ts';

// Buttons and shapes (docs/RUNTIME.md section 16). They are made for what they lie on. Where that was
// dark already they keep the colours of the page, and a button in a strong light colour keeps them
// everywhere. A dark button on a ground that was light gets a line: nobody would see where it ends.

type Host = {
  roots(): Iterable<Root>;
  /** Has the sheets of a root written again now. */
  adopt(root: Root): void;
  /** Runs in a test build after a look. */
  done(): void;
  gate: Gate;
};
let host: Host | null = null;

/** Every colour of ours is `light-dark(<the one of the page>,<ours>)`. */
const LIGHT = 'color-scheme:light!important';
const DARK = 'color-scheme:dark!important';
const INSIDE = ':where(&)>*,:where(&)::before,:where(&)::after';
const KEPT_ON = `${KEPT}:`;
const KEEPS = `${LIGHT};${KEPT_ON}`;
const FLIP = '--dm--flip:';
const RING = `box-shadow:inset 0 0 0 1px ${literalSlot('bd', '#000')}!important`;

const BUTTONS = 'a,button,summary,[role=button],input:is([type=submit],[type=button])';
const FIELDS = 'input,select,textarea';
const TARGETS = `${BUTTONS},${FIELDS}`;
const NAMES = /^(?:a|button|summary|input|select|textarea)$/;
/** The same as a question for TARGETS, that is asked for every element. */
const isTarget = (element: Element) =>
  NAMES.test(element.localName) || real(element).getAttribute('role') === 'button';
/** So many elements with the same name and classes are looked at, and asked whether they are seen. */
const MAX_ALIKE = 12;
const MAX_ASKED = 60;
/** So many that are not seen are waited for, of each kind and of all. */
const MAX_HIDDEN = 3;
const MAX_AWAITED = 400;
/** So many of them are parts that are not shown. */
const MAX_PARTS = 100;
const MAX_HEIGHT = 100;
const MAX_WIDTH = 520;
const MAX_INSIDE = 30;
/** Above this many rules a look finds out which ones are for something that is gone. */
const MAX_RULES = 500;
/** So many of them are asked for in one look. */
const MAX_SOUGHT = 50;

/** Below this contrast an edge cannot be seen, and a text cannot be read. */
const FAINT_EDGE = 1.35;
const READABLE = 2.5;
/** From this contrast on a shape is seen well. */
const CLEAR = 3;

// ---- what a button looks like ----

type Shape = {
  /** From the button to the box that is seen, and the part of it that draws it. */
  path: Element[];
  part: string | null;
  style: CSSStyleDeclaration;
  fill: Color | null;
  line: Color | null;
};

function lineOf(style: CSSStyleDeclaration): Color | null {
  if (style.borderWidth === '0px') return null;
  for (const side of ['top', 'right', 'bottom', 'left']) {
    if (parseFloat(style.getPropertyValue(`border-${side}-width`)) < 0.5) continue;
    const color = parseColor(style.getPropertyValue(`border-${side}-color`));
    if (color && color[3] > 0.1) return color;
  }
  return null;
}

/** The box of a button: itself, or the only element in it. `like`: it is where this one has it. */
function shapeOf(button: Element, like?: Shape): Shape | null {
  const path: Element[] = [];
  for (let box: Element | null = button; box && path.length < 3; box = box.firstElementChild) {
    path.push(box);
    const isThere = path.length === like?.path.length;
    for (const part of like ? (isThere ? [like.part] : []) : [null, '::before', '::after']) {
      const style = styleOf(box, part);
      if (part && !isCover(style, box)) continue;
      const [fill, line] = [solid(style.backgroundColor), lineOf(style)];
      if (fill || line || style.backgroundImage !== 'none')
        return { path, part, style, fill, line };
    }
    if (isThere || box.childElementCount !== 1) return null;
  }
  return null;
}

/** Is there a drawing in an element that has no switch? Its colours are changed in the sheet. */
function hasDrawing(element: Element): boolean {
  return [element, ...real(element).querySelectorAll('*')].some((one) =>
    [null, '::before', '::after'].some((part) => {
      if (isSkipped(one)) return false;
      const { backgroundImage: image } = getComputedStyle(one, part);
      return image.includes('url(') && shownIn(image) === null;
    }),
  );
}

/** Can the edge of a box be seen? `isRinged`: the shadow that it has is the line of ours. */
function hasEdge({ style, fill, line }: Shape, { rgb }: Ground, isRinged: boolean): boolean {
  const isSeen = (color: Color) => contrast(over(color, rgb), rgb) >= FAINT_EDGE;
  if ((fill && isSeen(fill)) || (line && isSeen(line))) return true;
  const shadows = isRinged ? [] : (style.boxShadow.match(COLOR) ?? []);
  return shadows.map(parseColor).some((color) => !!color && color[3] > 0.3 && isSeen(color));
}

// ---- looking ----

/** `ring`: a line of ours. `text`: what the rule says, `finish`: or what it says in the end. */
type Choice = {
  form: Form | 'ring';
  text: string;
  element: Element;
  /** The ground that it is for, or null: it is for everything like this element. */
  ground: Ground | null;
  /** It is for a line or a part of an element, that can have a ground of its own. */
  isPart?: boolean;
  isLabel?: boolean;
  finish?: () => string | null;
  /** Is it harder to see now than on the page, and than in our colours? */
  isWorse?: () => boolean;
};
type Look = {
  root: Root;
  /** What was walked over, by the names of the elements. */
  kinds: Map<string, Kind[]>;
  /** Is that all that the root has? */
  isAll: boolean;
  known: Known;
  /** Selectors that could be for a button, and whether each such button wants its rule. */
  votes: Map<string, boolean>;
  chosen: Map<string, Choice>;
  /** Selectors of rules for a ground that is no longer as on the page. */
  wrong: Set<string>;
};
/** Elements that a rule is for: their name, a class of them, and what the rule asks for. */
type Same = { name: string; mark: string; selector: string };
/**
 * A rule for what is on one ground. `isInside`: it is in the element that paints this. `wasKept`: that
 * was as on the page.
 */
type Here = Same & { isPart: boolean; isInside: boolean; wasKept: boolean };
/** What is known about the rules of a root, by selector. Components like each other have the same. */
type Known = {
  /** The element that a rule was made for. */
  made: Map<string, WeakRef<Element>>;
  here: Map<string, Here>;
  /** The colour of the page for a text that has it from outside of its button. */
  inks: Map<string, string>;
  /** Rules that made a text hard to read all the same. */
  refused: Set<string>;
  /** Rules that were for something else too at the last look at everything, or since then. */
  unfit: Set<string>;
  /** Above this many rules it is time to look which ones are still needed. */
  limit: number;
};
const isRefused = ({ refused, unfit }: Known, key: string) => refused.has(key) || unfit.has(key);
let known = new WeakMap<Root, Known>();
function knownOf(root: Root): Known {
  let one = known.get(root);
  if (!one) {
    one = {
      made: new Map(),
      here: new Map(),
      inks: new Map(),
      refused: new Set(),
      unfit: new Set(),
      limit: MAX_RULES,
    };
    known.set(root, one);
  }
  return one;
}

/** Everything that keeps an element with what is in it as on the page, or null when that is a lot. */
function keepsOf(element: Element, most: number): string | null {
  const isLarge = real(element).querySelectorAll('*').length > most;
  return isLarge || hasDrawing(element) ? null : KEEPS;
}

/** Looks at one button, and chooses a rule for it and the ones like it. */
function lookAtButton(button: Element, shape: Shape, { root, known, votes, chosen }: Look) {
  const [box, boxes, exact] = [shape.path.at(-1)!, shape.path.map(exactly), exactly(button)];
  const { width, height } = boxOf(box);
  if (!exact || boxes.includes(null)) return;
  if (height < 8 || height > MAX_HEIGHT || width > MAX_WIDTH) return;
  const { ground, isSeen } = groundOf(button);
  if (!isSeen) wait(button);
  if (ground.isKept === null) return;
  const own = ground.isKept ? onGround(button, ground, watch) : null;
  const same = pathTo(button, exact);
  const ring = `${pathTo(button, boxes.join('>'))}:where(:not(:focus-visible))`;
  const choose = (selector: string | null, text: string | null, form: Choice['form'] = 'whole') => {
    if (!selector || text === null || isRefused(known, selector)) return;
    chosen.set(selector, { form, text, element: button, ground: selector === own ? ground : null });
  };

  const { fill, style } = shape;
  // every scheme of the page is dark now, so a light one is ours
  const isKept = getComputedStyle(button).colorScheme === 'light';
  const isField = button.matches(FIELDS) && !button.matches(BUTTONS);
  const isLost = !!fill && !hasEdge(shape, ground, root.kept.rules.has(ring));
  const keeps = () => (isField ? null : keepsOf(button, MAX_INSIDE));
  const wasDark = !isKept && isAsBefore([style.backgroundColor], style.color);
  const isTurned = () => isKept || wasDark === false || isLifted(textIn(button)?.ink ?? '');
  const isRinged = isLost && (ground.isKept ? isField || !own : wasDark === true);
  const isStrong = !ground.isKept && !!fill && fill[1] >= STRONG && isTurned();
  if (ground.isKept) {
    const isTab = button.matches('[role=tab]') || (!isKept && fill && isJoined(box, rgbOf(fill)));
    if (!isTab) choose(own, keeps());
  }
  if (isRinged) choose(ring, RING, 'ring');
  if (isStrong) choose(same, keeps());
  if (isRinged || isStrong) pin(root, shape.path);
  if (own) vote(votes, own, chosen.has(own));
  // on a kept ground they do nothing
  if (ground.isKept && !isRinged) return;
  vote(votes, ring, isRinged);
  vote(votes, same, isStrong);
}

const vote = (votes: Map<string, boolean>, selector: string, isWanted: boolean) =>
  votes.set(selector, isWanted && votes.get(selector) !== false);

/** The buttons that are looked at: some of each kind. */
function* buttonsIn(elements: Iterable<Element>): Generator<Element[]> {
  type Kind = { asked: number; hidden: number; shown: Element[] };
  const kinds = new Map<string, Kind>();
  for (const element of elements) {
    const parent = real(element.parentElement ?? element);
    const names = [element, parent].map((one) => `${one.localName} ${one.getAttribute('class')}`);
    let kind = kinds.get(names.join());
    if (!kind) kinds.set(names.join(), (kind = { asked: 0, hidden: 0, shown: [] }));
    if (kind.shown.length >= MAX_ALIKE || kind.asked++ >= MAX_ASKED) continue;
    if (isVisible(element)) kind.shown.push(element);
    else if (kind.hidden++ < MAX_HIDDEN) wait(element);
  }
  for (const { shown } of kinds.values()) yield shown;
}

/** Chooses the rule that gives a picture of the page back. */
function choosePicture({ element, ground }: Drawn, { part, isPlate }: Picture, look: Look) {
  const { root, chosen, known } = look;
  const exact = exactly(element);
  const isPart = ground.element === element;
  if (isPart) watch(element);
  const selector = !exact
    ? null
    : isPart
      ? pathTo(element, exact)
      : onGround(element, ground, watch);
  if (!selector) return;
  // it is not the rule for the lines of this element
  if (isPart) pin(root, [element]);
  const key = `:is(${selector})${part}`;
  if (isRefused(known, key) || chosen.has(key)) return;
  chosen.set(key, { form: 'picture', text: KEPT_ON, element, ground, isPart, isLabel: isPlate });
}

/** Chooses the rule for a shape and the ones like it. */
function chooseShape(shape: Drawn, look: Look) {
  const { form, element, ground, picture } = shape;
  if (picture) return choosePicture(shape, picture, look);
  const { root, chosen, known } = look;
  const isPseudo = form === '::before' || form === '::after';
  const exact = exactly(element);
  if (!exact) return;
  const isDrawing = element.localName === 'svg';
  const all = isDrawing ? KEEPS : form === 'whole' && keepsOf(element, MAX_INSIDE);
  const is = form === 'whole' && !all ? 'box' : form;
  const isAnywhere = is === 'rim' || is === 'faint';
  const isOwn = isAnywhere || ground.element === element;
  // with other classes it can have another ground
  if (isOwn && is !== 'faint') watch(element);
  const selector = isOwn
    ? pathTo(element, exact)
    : onGround(element, ground, watch, is === 'box' || is === 'edge' ? exact : undefined);
  if (!selector) return;
  if (isOwn || is === 'box' || is === 'edge') pin(root, [element]);
  const key = isPseudo ? selector + form : selector;
  if (isRefused(known, key) || chosen.has(key)) return;
  const text = is === 'faint' ? FLIP : is === 'whole' ? all || '' : LIGHT;
  const isPart = isPseudo || is === 'edge';
  const isLabel = is === 'whole';
  const choice: Choice = { form: is, text, element, ground: null, isPart, isLabel };
  if (!isAnywhere) choice.ground = ground;
  if (!isAnywhere && is !== 'edge' && !root.kept.rules.has(key)) {
    const [before, was] = [strengthOf(shape), pageColorOf(ground)];
    // a dark line on a strong colour that we have made darker
    choice.isWorse = () => {
      const now = strengthOf(shape);
      return now < CLEAR && now < before && now < strengthOf(shape, was) - 0.05;
    };
  }
  if (is === 'rim') choice.finish = () => fixed(element, 'background-color');
  if (is === 'edge') {
    const ours = linesOf(styleOf(element));
    const isBetween = isOnKept(element) === false;
    choice.finish = () => {
      const lines = linesOf(styleOf(element));
      const isLouder = lines.some(
        ([, color], i) => edgeOf(color, ground) > edgeOf(ours[i]![1], ground),
      );
      // beside a ground that turned dark a light line would stand out more than it did
      if (isBetween && isLouder) return null;
      return lines.map(([name]) => fixed(element, name)).join(';');
    };
  }
  chosen.set(key, choice);
}

const edgeOf = (color: string, { rgb }: Pick<Ground, 'rgb'>) =>
  contrast(over(parseColor(color) ?? [0, 0, 0, 0], rgb), rgb);

/** The best contrast of a colour in a shape to a ground. */
const strengthOf = (shape: Drawn, rgb = shape.ground.rgb) =>
  Math.max(...colorsIn(shape).map((color) => edgeOf(color, { rgb })));

/** A declaration for the colour that a property has now. */
const fixed = (element: Element, name: string) =>
  `${name}:${styleOf(element).getPropertyValue(name)}!important`;

/** Does what is drawn on an element, or by it, lie on something that stays? null: not known. */
const isStaying = (element: Element, isPart = false) =>
  (isPart ? paintOf(element)?.isKept : null) ?? isOnKept(element);

const sameAs = (element: Element, selector: string): Same => {
  const { localName, classList } = real(element);
  return { name: localName, mark: classList[0] ?? '', selector };
};

/** What a rule is for, as far as a look has met it. */
const metBy = ({ kinds }: Look, { name, mark, selector }: Same): Element[] =>
  (kinds.get(name) ?? [])
    .filter(
      ({ names, alike }) => names?.includes(mark) !== false && real(alike[0]!).matches(selector),
    )
    .flatMap(({ alike }) => alike);

/** Takes a rule back. */
function drop(root: Root, key: string) {
  const { made, here } = knownOf(root);
  dropRule(root.kept, key);
  here.delete(key);
  made.delete(key);
}

/** The selector of a rule without the part of an element that it is for. */
const elementsOf = (key: string) => key.replace(/::(?:before|after)$/, '');

/** Takes back rules for what the page has removed, when there are many. */
function dropOld(root: Root) {
  const { kept, node } = root;
  const own = knownOf(root);
  if (kept.rules.size <= own.limit) return;
  let sought = 0;
  for (const key of [...kept.rules.keys()]) {
    const element = own.made.get(key)?.deref();
    if (element && real(element).isConnected) continue;
    if (++sought > MAX_SOUGHT) return;
    const found = node.querySelector(elementsOf(key));
    if (found) own.made.set(key, new WeakRef(found));
    else drop(root, key);
  }
  own.limit = Math.max(MAX_RULES, 2 * kept.rules.size);
}

/** Is everything that a rule for a kept ground is for on one? null: a look at everything can tell. */
function isAllKept(look: Look, selector: string, choice: Choice): boolean | null {
  const { root, isAll } = look;
  const { element, isPart, isLabel } = choice;
  const all = isAll
    ? metBy(look, sameAs(element, selector))
    : [...root.node.querySelectorAll(selector)].filter((one) => isVisible(one)).slice(0, MAX_ASKED);
  let isSure = true;
  for (const one of all) {
    let isOn = isStaying(one, isPart);
    // what is in view tells where it is
    if (isOn === null && !isAll) isOn = groundOf(one).isSeen ? isStaying(one, isPart) : null;
    if (isOn === false) return false;
    if (isOn === null) isSure = isAll;
  }
  if (isLabel && isPanel(all.map(boxOf))) return false;
  return isSure || null;
}

/** Are these boxes so close to each other that they make up a large one? */
function isPanel(boxes: DOMRect[]): boolean {
  const seen = boxes.filter(({ width, height }) => width && height);
  if (seen.length < 4) return false;
  const [left, top] = [Math.min(...seen.map((b) => b.left)), Math.min(...seen.map((b) => b.top))];
  const width = Math.max(...seen.map((b) => b.right)) - left;
  const height = Math.max(...seen.map((b) => b.bottom)) - top;
  const covered = seen.reduce((sum, box) => sum + box.width * box.height, 0);
  return width * height > MAX_AREA && covered > 0.5 * width * height;
}

/** Finds the rules whose elements lie on a ground now that has changed. */
function review(look: Look) {
  for (const [key, one] of look.known.here) {
    const { isPart, isInside, wasKept } = one;
    const isOff = (element: Element) => {
      const paint = isPart ? paintOf(element) : null;
      const around = isInside ? above(element) : null;
      // the pictures of a page change one after another: this one was still the one of the page
      if (wasKept && isDimmed(paint ?? around)) return true;
      return (paint?.isKept ?? (around ? around.isKept : isOnKept(element))) === false;
    };
    if (metBy(look, one).some(isOff)) look.wrong.add(key);
  }
}

/** Everything in one part of a root that was walked over. */
type Part = { root: Root; tops: Element[]; kinds: Kind[]; isAll: boolean };

/** Looks at buttons and shapes. Gives back the rules that are new. It can wait at every yield. */
function* lookAt({ root, tops, kinds, isAll }: Part): Generator<void, Map<string, Choice>> {
  const known = knownOf(root);
  const news = { votes: new Map(), chosen: new Map(), wrong: new Set<string>() };
  const all: Look = { root, kinds: Map.groupBy(kinds, ({ name }) => name), isAll, known, ...news };
  const { votes, chosen, wrong } = all;
  if (isAll) known.unfit.clear();
  for (const alike of buttonsIn(targetsIn(tops))) {
    let last: Shape | undefined;
    for (const button of alike) {
      const shape: Shape | null = (last && shapeOf(button, last)) ?? shapeOf(button);
      // what has the same classes in the same place has none either
      if (!shape) break;
      lookAtButton(button, shape, all);
      last = shape;
    }
    yield;
  }
  review(all);
  dropOld(root);
  for (const [selector, isWanted] of votes) {
    if (!isWanted) chosen.delete(selector);
    if (isAll && !chosen.has(selector)) drop(root, selector);
  }
  // without its rule it can need another one
  keepLater([...wrong].flatMap((key) => known.made.get(key)?.deref() ?? []));
  for (const key of wrong) {
    chosen.delete(key);
    drop(root, key);
  }
  const kept = [...chosen].filter(([, { form }]) => form === 'whole').map(([selector]) => selector);
  const isButton = (element: Element, isKept: boolean) =>
    isTarget(element) &&
    (isKept
      ? kept.some((selector) => real(element).matches(selector))
      : boxOf(element).height >= 8);
  for (const shapes of shapesIn(kinds, { isButton, wait })) {
    for (const shape of shapes) chooseShape(shape, all);
    yield;
  }
  for (const [key, choice] of chosen) {
    const selector = elementsOf(key);
    const isNew = !root.kept.rules.has(key);
    const { ground, element, isPart = false } = choice;
    const isRight =
      !isNew || !ground || (isStill(ground) ? isAllKept(all, selector, choice) : null);
    if (isRight === false) known.unfit.add(key);
    // what changed while this look waited leads to the next one by itself
    if (isRight === null && !isAll) keepAgain();
    if (!isRight || !write(root, key, choice, known.inks.get(key))) chosen.delete(key);
    else if (ground) {
      const isInside = isWithin(element, ground.element ?? element);
      const wasKept = ground.isKept === true;
      known.here.set(key, { ...sameAs(element, selector), isPart, isInside, wasKept });
    }
  }
  return chosen;
}

/** Adds the rule for a selector, or changes it. False when it is there already. */
function write(root: Root, selector: string, choice: Choice, ink = ''): boolean {
  const { form, text, element } = choice;
  const { gate } = host!;
  const parts = ink ? [text, ink] : [text];
  // an element in a button can have a scheme of its own
  if (form === 'whole') parts.push(gate.wrap('', '& *', KEEPS));
  else if (!/::[a-z]+$/.test(selector)) {
    if (text === LIGHT) parts.push(gate.wrap('', INSIDE, DARK));
    if (text === KEPT_ON) parts.push(gate.wrap('', INSIDE, `${KEPT_ON}initial`));
  }
  // one rule: the sheet takes them one by one
  const rule = gate.wrap('', selector, parts.join(';'));
  knownOf(root).made.set(selector, new WeakRef(element));
  pin(root);
  if (root.kept.rules.get(selector) === rule) return false;
  dropRule(root.kept, selector);
  addRule(root.kept, selector, rule);
  return true;
}

/** The first text in a button, and what it is on. */
function textIn(button: Element): { ink: string; ground: Rgb } | null {
  const texts = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { data, parentElement: parent } = texts.currentNode as Text;
    if (!data.trim() || !parent) continue;
    let fill = null;
    for (let at: Element | null = parent; at && !fill; at = parentOf(at)) {
      fill = solid(styleOf(at).backgroundColor);
    }
    return { ink: styleOf(parent).color, ground: rgbOf(fill ?? [0, 0, 0, 1]) };
  }
  return null;
}

function isReadable({ ink, ground }: { ink: string; ground: Rgb }): boolean {
  const color = parseColor(ink);
  return !color || contrast(over(color, ground), ground) >= READABLE;
}

/** The colour that a text had on the page, for a text that has it from outside of its button. */
function inkFor({ ink, ground }: { ink: string; ground: Rgb }): string {
  const colors = currentRender()
    .sourcesOf('fg', ink, [])
    .map((source) => parseColor(source)!);
  const reads = (color: Color) => contrast(rgbOf(color), ground);
  const [best] = colors.sort((a, b) => reads(b) - reads(a));
  if (!best || reads(best) < READABLE) return '';
  return `color:${printColor([best[0], best[1], best[2]], best[3])}`;
}

/** Brings the styles up to date, and finds the colours that are still moving. */
function freshLook() {
  freshStyle();
  readFades(Array.from(host!.roots(), ({ node }) => node));
}

/**
 * Takes back what makes a text unreadable, or gives the text its colour. True when that has to be
 * looked at again. What is done is taken out of `added`.
 */
function check(added: Map<Root, Map<string, Choice>>, isLast: boolean): boolean {
  let isAgain = false;
  freshLook();
  for (const [root, choices] of added) {
    const { refused, inks } = knownOf(root);
    for (const [selector, choice] of choices) {
      const { form, element, finish, isWorse } = choice;
      delete choice.isWorse;
      if (isWorse?.()) {
        refused.add(selector);
        choices.delete(selector);
        drop(root, selector);
        continue;
      }
      if (finish) {
        const text = finish();
        delete choice.finish;
        if (text) write(root, selector, Object.assign(choice, { text }));
        else {
          refused.add(selector);
          drop(root, selector);
        }
        continue;
      }
      const words = form === 'whole' ? textIn(element) : null;
      const isGood = !words || isReadable(words);
      const ink = isGood || isLast ? '' : inkFor(words);
      if (ink) {
        inks.set(selector, ink);
        isAgain = write(root, selector, choice, ink) || isAgain;
        continue;
      }
      choices.delete(selector);
      if (isGood) continue;
      refused.add(selector);
      drop(root, selector);
    }
    sheetOf(root.kept);
  }
  return isAgain;
}

/** Roots with new rules, each with the frame in which they came. */
const still = new Map<Root, unknown>();
/** The sheets that keep everything from moving into them. */
const quiet = new WeakSet<CSSStyleSheet>();
export const isQuiet = (sheet: CSSStyleSheet) => quiet.has(sheet);
const frameNow = () => document.timeline.currentTime;

/** Another sheet of ours changes, or the page rests. In the frame of the new rules it is too early. */
export function letMoveToo() {
  for (const [root, frame] of still) {
    if (frame === frameNow()) continue;
    const { node } = root;
    node.adoptedStyleSheets = node.adoptedStyleSheets.filter((sheet) => !quiet.has(sheet));
    still.delete(root);
  }
}

const letMoveAll = guard(() => {
  letMoveToo();
  if (still.size) letMoveLater();
});

/**
 * One sheet less can have every style of a page computed again (P163), so it goes with another
 * change, or when the page rests.
 */
function letMoveLater() {
  const delay = document.readyState === 'complete' ? 1000 : 4000;
  // a page that animates all the time has no idle time at all
  const rest = () => requestIdleCallback(letMoveAll, { timeout: 4000 });
  void scheduler.postTask(rest, { priority: 'background', delay });
}

/** Shows new rules, without a transition into them. */
function show(added: Map<Root, Map<string, Choice>>) {
  const { gate, adopt } = host!;
  for (const [root, choices] of added) {
    adopt(root);
    const rules = [...choices].map(([selector, { form }]) => {
      const where = form === 'whole' ? `${selector},${selector} *` : selector;
      return gate.wrap('', where, 'transition:none!important');
    });
    if (!rules.length) continue;
    const sheet = ownSheet(rules.join('\n'));
    quiet.add(sheet);
    root.node.adoptedStyleSheets.push(sheet);
    if (!still.size) letMoveLater();
    still.set(root, frameNow());
  }
  const isKeeping = [...added.values()].some((choices) =>
    [...choices.values()].some(
      ({ form, finish, isWorse }) => form === 'whole' || finish || isWorse,
    ),
  );
  if (isKeeping && check(added, false)) check(added, true);
}

// ---- when ----

/** What has come since the last look. */
const fresh = new Set<Element>();
/** Above this many of them it is time to look which ones the page has removed again. */
const MANY = 200;
let most = MANY;
/** What the styles were at the last look at everything. */
let looked = '';
let isQueued = false;
/** After a look the page has rest from the next one of its sort for this many times as long. */
const REST = 20;
/** The longest rest that is only there because the looks find nothing, in ms. */
const MAX_PAUSE = 1000;
let restUntil = 0;
/** The styles at the last look at everything, and so many times is the rest longer since then. */
let lookedLast = '';
let calm = 1;
/** Other classes lead to no look before this. */
let classesUntil = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let wakeAt = 0;

/** Looks at this time at the latest. */
function lookAtTime(time: number) {
  const left = time - performance.now();
  if (left <= 0) return keepLater();
  if (timer !== undefined && wakeAt <= time) return;
  clearTimeout(timer);
  wakeAt = time;
  timer = setTimeout(() => {
    timer = undefined;
    keepLater();
  }, left);
}

/** Looks of this document so far, in test builds. */
export const looks = { all: 0, some: 0, ms: 0, longest: 0 };

/** Is there a look to come? */
export const isKeepingLater = () => isQueued || timer !== undefined || going.length > 0;

const stamp = () => {
  const sheets = Array.from(host!.roots(), (root) => root.sheets);
  return [work.mirrors, work.edits, currentVersion(), picturesShown(), ...sheets].join();
};

const topsIn = ({ node }: Root): Element[] =>
  node instanceof Document ? [node.body ?? []].flat() : [...node.children];

/** What is looked at in every root: what is new, and all of a component on a ground that changed. */
function newTops(): Map<Node, Element[]> {
  const tops = new Map<Node, Element[]>();
  for (const element of fresh) {
    const plain = real(element);
    if (!plain.isConnected) continue;
    let around = plain.parentElement;
    while (around && !fresh.has(around)) around = real(around).parentElement;
    if (around) continue;
    const node = plain.getRootNode();
    const others = tops.get(node);
    if (others) others.push(element);
    else tops.set(node, [element]);
  }
  if (!turned.size) return tops;
  for (const root of host!.roots()) {
    const { host: around } = root.node as Partial<ShadowRoot>;
    if (around && [...turned].some((ground) => isWithin(around, ground)))
      tops.set(root.node, topsIn(root));
  }
  return tops;
}

/** The buttons among elements and in them. */
function* targetsIn(tops: Element[]): Generator<Element> {
  for (const top of tops) {
    if (isTarget(top)) yield top;
    if (real(top).firstElementChild) yield* real(top).querySelectorAll(TARGETS);
  }
}

/** So long a look goes on before the page has its turn, in ms. */
const TURN = 8;
/** A look with what it knows, what it still has to do, and how long it took so far. */
type Going = { memo: Memo; steps: Generator<void>; isAll: boolean; ms: number };
/** Looks that wait for their next turn. */
let going: Going[] = [];

/** A look in steps. It can wait at every yield. */
function* stepsOf(isAll: boolean, { floating, veiled }: Memo): Generator<void> {
  tidy();
  for (const part of changed) {
    const [before, now] = [watched.get(part), signOf(part)];
    if (before === now) continue;
    fresh.add(part);
    if (before) watched.set(part, now);
  }
  reviewGrounds(isAll);
  const parts: Part[] = [];
  const news = isAll ? null : newTops();
  // what comes while this look waits is for the next one
  for (const all of [fresh, changed, turned]) all.clear();
  most = MANY;
  for (const root of host!.roots()) {
    const tops = news ? (news.get(root.node) ?? []) : topsIn(root);
    if (tops.length) parts.push({ root, tops, kinds: yield* walk(tops, waitForPart), isAll });
  }
  // before anything is written: afterwards a question costs a new style of the page
  for (const { kinds } of parts) watchLight(kinds);
  yield;
  const added = new Map<Root, Map<string, Choice>>();
  for (const part of parts) {
    const rules = yield* lookAt(part);
    if (rules.size || part.root.kept.version < 0) added.set(part.root, rules);
  }
  for (const part of floating) watch(part);
  for (const part of veiled) waitForLight(part);
  if (!added.size) return;
  yield;
  show(added);
}

/** Goes on with a look for one turn. */
function go(one: Going) {
  const start = performance.now();
  let took: number;
  let isDone: boolean | undefined;
  do {
    isDone = one.steps.next().done;
    took = performance.now() - start;
  } while (!isDone && took < TURN);
  readFades([]);
  one.ms += took;
  if (__PROBE__) {
    looks.ms += took;
    looks.longest = Math.max(looks.longest, took);
  }
  if (!isDone) {
    going.push(one);
    void scheduler.postTask(goOn, { priority: 'user-blocking' });
    return;
  }
  if (one.isAll) {
    const rest = REST * one.ms;
    restUntil = performance.now() + Math.max(rest, Math.min(MAX_PAUSE, rest * calm));
    // what has changed in the meantime
    if (looked !== stamp()) keepLater();
  } else {
    classesUntil = performance.now() + REST * one.ms;
    pausedUntil = Math.max(pausedUntil, classesUntil);
  }
  if (!__PROBE__) return;
  looks[one.isAll ? 'all' : 'some']++;
  if (!going.length) host?.done();
}

const goOn = guard(() => {
  const one = going.shift();
  if (!host || !one) return;
  // a computed colour is the one of the cover: everything is looked at when it is gone
  if (isCovering()) {
    going = [];
    looked = '';
    return;
  }
  freshLook();
  resumeLook(one.memo);
  go(one);
});

const look = guard(() => {
  isQueued = false;
  if (!host || isCovering()) return;
  const now = performance.now();
  const isOld = looked !== stamp() && !going.some(({ isAll }) => isAll);
  const isAll = isOld && now >= restUntil;
  if (isOld && !isAll) lookAtTime(restUntil);
  if (stirred.size && !isAll && now < pausedUntil) lookAtTime(pausedUntil);
  if (isAll) {
    looked = stamp();
    calm = looked === lookedLast && now - restUntil < MAX_PAUSE ? Math.min(2 * calm, MAX_PAUSE) : 1;
    lookedLast = looked;
  } else if (!fresh.size && !changed.size && (!stirred.size || now < pausedUntil)) {
    if (__PROBE__ && !going.length) host.done();
    return;
  }
  freshLook();
  const memo = startLook(isAll);
  go({ memo, steps: stepsOf(isAll, memo), isAll, ms: 0 });
});

/** Looks before the next paint, at new elements, or at everything when the styles are others. */
export function keepLater(elements?: Iterable<Element>) {
  if (!host) return;
  if (elements) {
    const before = fresh.size;
    for (const element of elements) if (!isSilent(element)) fresh.add(element);
    if (fresh.size === before) return;
  }
  // where nothing is painted there is no look, and a frame that is not shown can go on for hours
  if (fresh.size > most) {
    for (const element of fresh) if (!real(element).isConnected) fresh.delete(element);
    most = Math.max(MANY, 2 * fresh.size);
  }
  if (isQueued) return;
  isQueued = true;
  requestAnimationFrame(look);
}

/** Looks at everything again: the page has other colours, or shows other parts. */
export function keepAgain() {
  looked = '';
  going = going.filter(({ isAll }) => !isAll);
  keepLater();
}

/**
 * Parts of the page whose classes decide what is on them or what they are on, and what each of them
 * painted. '': that does not tell everything.
 */
let watched = new WeakMap<Element, string>();
/** Those that have other classes since the last look. */
const changed = new Set<Element>();
const signOf = (part: Element) => {
  const { rgb, isKept } = paintOf(part) ?? {};
  return `${rgb} ${isKept}`;
};

/** Does a rule not fit an element any more that had these classes? */
function isUnnamed(element: Element, before: string | null): boolean {
  if (pinned.has(nameWith(element, before))) return true;
  if (!before || !loose.has(nameWith(element, before))) return false;
  const { classList } = real(element);
  if (before.split(/\s+/).some((name) => name && !classList.contains(name))) return true;
  loose.add(nameWith(element, real(element).getAttribute('class')));
  return false;
}

const classes = new MutationObserver(
  guard((records: MutationRecord[]) => {
    const before = fresh.size + changed.size;
    for (const { target, oldValue } of records) {
      const element = target as Element;
      if (real(element).getAttribute('class') === oldValue) continue;
      if (isUnnamed(element, oldValue)) fresh.add(real(element).closest(BUTTONS) ?? element);
      if (watched.has(element)) changed.add(element);
    }
    if (fresh.size + changed.size > before) lookAtTime(classesUntil);
  }),
);

const CLASS = { attributeFilter: ['class'], attributeOldValue: true };

/** Names and classes that a rule asks for exactly. With another class an element needs another rule. */
const pinned = new Set<string>();
const MAX_PINNED = 5000;
let pinnedIn = new WeakSet<Root>();

/** Says that a root has a rule, and that it is for elements with exactly the classes of these. */
function pin(root: Root, elements: Element[] = []) {
  if (pinned.size > MAX_PINNED) pinned.clear();
  for (const element of elements)
    pinned.add(nameWith(element, real(element).getAttribute('class')));
  if (pinnedIn.has(root)) return;
  pinnedIn.add(root);
  classes.observe(root.node, { ...CLASS, subtree: true });
}

/** `isGround`: only its own colour counts. */
function watch(part: Element, isGround = false) {
  if (isGround) watchGround(part);
  if (watched.get(part) === '') return;
  watched.set(part, isGround ? signOf(part) : '');
  classes.observe(part, CLASS);
}

/** Grounds with something on them that depends on it, and what each painted at the last look. */
const grounds = new Set<WeakRef<Element>>();
let signs = new WeakMap<Element, string>();
/** What `themes` watches. */
let heard = new WeakSet<Element>();
const MAX_GROUNDS = 500;
/** Elements whose attributes have changed that grounds are in: a theme can hang on them. */
const stirred = new Set<Element>();
/** Grounds that paint something else now. */
const turned = new Set<Element>();
/** So long nobody looks at the grounds after changes that meant nothing to them, in ms. */
let pause = 0;
let pausedUntil = 0;

const themes = new MutationObserver(
  guard((records: MutationRecord[]) => {
    for (const { target, attributeName, oldValue } of records) {
      const element = target as Element;
      if (real(element).getAttribute(attributeName!) !== oldValue) stirred.add(element);
    }
    if (stirred.size) lookAtTime(pausedUntil);
  }),
);

/** Has a look at a ground again when it, or something that it is in, has other attributes. */
function watchGround(ground: Element) {
  if (!signs.has(ground)) {
    grounds.add(new WeakRef(ground));
    for (let at: Element | null = ground; at; at = parentOf(at)) {
      if (heard.has(at)) continue;
      heard.add(at);
      themes.observe(at, { attributes: true, attributeOldValue: true });
    }
  }
  signs.set(ground, signOf(ground));
}

/** Watches what turned dark with something on it that did too: when it is dark by itself that stays. */
function watchLight(kinds: Kind[]) {
  for (const { alike, paint, outer } of kinds) {
    if (paint?.isKept !== false || outer.isKept !== false) continue;
    for (const one of alike) {
      const { element, isKept } = above(one);
      if (element && isKept === false && (signs.has(element) || grounds.size < MAX_GROUNDS))
        watchGround(element);
    }
  }
}

/** Finds the grounds that something around them has changed. */
function reviewGrounds(isAll: boolean) {
  if (!stirred.size || (!isAll && performance.now() < pausedUntil)) return;
  const before = turned.size;
  for (const ref of grounds) {
    const ground = ref.deref();
    if (!ground || !isVisible(ground)) continue;
    if (![...stirred].some((one) => isWithin(ground, one))) continue;
    const now = signOf(ground);
    if (signs.get(ground) === now) continue;
    signs.set(ground, now);
    fresh.add(ground);
    turned.add(ground);
  }
  stirred.clear();
  pause = turned.size > before ? 0 : Math.min(MAX_PAUSE, 2 * pause || 50);
  pausedUntil = performance.now() + pause;
}

let sight: IntersectionObserver | null = null;
/** Elements that are waited for, or were seen: false. Each is waited for once. */
let awaited = new WeakMap<Element, boolean>();
/** Those that were not shown at all, and may never be in view as a whole. */
let parts = new WeakSet<Element>();
/** What is waited for now. */
type Queue = { most: number; refs: Set<WeakRef<Element>> };
const queues = {
  elements: { most: MAX_AWAITED - MAX_PARTS, refs: new Set() } as Queue,
  parts: { most: MAX_PARTS, refs: new Set() } as Queue,
};

function waitIn({ most, refs }: Queue, element: Element) {
  if (!sight || awaited.has(element) || refs.size >= most) return;
  awaited.set(element, true);
  refs.add(new WeakRef(element));
  sight.observe(element);
}

/** Has an element looked at when it is in view. */
const wait = (element: Element) => waitIn(queues.elements, element);

function waitForPart(part: Element) {
  parts.add(part);
  waitIn(queues.parts, part);
}

/** Forgets what the page has removed. Nobody says it when that happens. */
function tidy() {
  for (const ref of grounds) {
    const ground = ref.deref();
    if (ground && real(ground).isConnected) continue;
    grounds.delete(ref);
    if (ground) signs.delete(ground);
  }
  for (const { refs } of Object.values(queues)) {
    for (const ref of refs) {
      const element = ref.deref();
      const isGone = !element || !real(element).isConnected;
      if (!isGone && awaited.get(element)) continue;
      refs.delete(ref);
      if (!element || !isGone) continue;
      sight?.unobserve(element);
      // it can come back
      awaited.delete(element);
    }
  }
}

/** Photos and dark parts that had no opacity at the last look: later they are a ground too. */
const veils = new Set<WeakRef<Element>>();
/** Each is waited for once: the pictures of a slider come and go. */
let lifted = new WeakSet<Element>();
const MAX_VEILS = 50;

function waitForLight(part: Element) {
  if (lifted.has(part) || veils.size >= MAX_VEILS) return;
  lifted.add(part);
  veils.add(new WeakRef(part));
}

/**
 * Something has moved into its colour or its opacity. At the first look after the change it was
 * still what it comes from.
 */
const onMoved = guard(({ target }: Event) => {
  if (!(target instanceof Element)) return;
  if (signs.has(target)) {
    stirred.add(target);
    lookAtTime(pausedUntil);
  }
  let isLit = false;
  for (const ref of veils) {
    const part = ref.deref();
    const isHere = part && isWithin(part, target) && isSeen(part);
    if (part && !isHere) continue;
    veils.delete(ref);
    isLit ||= !!isHere;
  }
  if (isLit) keepAgain();
});
const MOVES = ['transitionend', 'animationend'];

/** So much of an element in view that its middle is. */
const IN_VIEW = 0.6;
const onSight = guard((entries: IntersectionObserverEntry[]) => {
  const seen = entries.filter(({ target, isIntersecting, intersectionRatio }) =>
    parts.has(target) ? isIntersecting : intersectionRatio >= IN_VIEW,
  );
  if (!seen.length) return;
  for (const { target } of seen) {
    sight?.unobserve(target);
    awaited.set(target, false);
  }
  keepLater(seen.map(({ target }) => target));
});

export function startKeeping(engine: Host) {
  host = engine;
  sight = new IntersectionObserver(onSight, { threshold: [0, IN_VIEW] });
  for (const name of MOVES) document.addEventListener(name, onMoved, true);
  keepAgain();
}

export function stopKeeping() {
  if (!host) return;
  host = null;
  sight?.disconnect();
  classes.disconnect();
  themes.disconnect();
  for (const name of MOVES) document.removeEventListener(name, onMoved, true);
  clearTimeout(timer);
  sight = null;
  timer = undefined;
  looked = lookedLast = '';
  restUntil = classesUntil = pausedUntil = pause = 0;
  calm = 1;
  [awaited, parts, watched] = [new WeakMap(), new WeakSet(), new WeakMap()];
  lifted = new WeakSet();
  for (const { refs } of Object.values(queues)) refs.clear();
  known = new WeakMap();
  [pinnedIn, signs, heard] = [new WeakSet(), new WeakMap(), new WeakSet()];
  loose.clear();
  going = [];
  for (const all of [fresh, changed, still, pinned, grounds, stirred, turned, veils]) all.clear();
  forgetGrounds();
}
