import { contrast, over, type Rgb, rgbOf } from '../core/color/contrast.ts';
import { type Color, parseColor } from '../core/color/parse.ts';
import { printColor } from '../core/color/roles.ts';
import { KEPT } from '../core/rewrite/filters.ts';
import type { Gate } from '../core/rewrite/gate.ts';
import { literalSlot } from '../core/template/slots.ts';
import { attribute } from './attributes.ts';
import { isCovering } from './curtain.ts';
import type { Root } from './engine.ts';
import { real } from './form.ts';
import {
  COLOR,
  endLook,
  forgetGrounds,
  type Ground,
  groundOf,
  isAsBefore,
  isIn,
  isOnKept,
  paintAt,
  parentOf,
  solid,
  startLook,
} from './grounds.ts';
import { guard } from './guard.ts';
import { picturesIn, picturesShown } from './images.ts';
import { ownSheet } from './own.ts';
import { addRule, clearRules, dropRule, sheetOf } from './rule-list.ts';
import { currentRender, currentVersion, work } from './sheets.ts';
import { freshStyle, isVisible } from './style.ts';
import { isLifted } from './written.ts';

// Buttons (docs/RUNTIME.md section 16). A button is made for what it lies on. Where that was dark
// already it keeps the colours of the page, and a strong light colour is kept everywhere. A dark
// button on a ground that was light gets a line: nobody would see where it ends.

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
const KEEPS = `color-scheme:light!important;${KEPT}:`;
const RING = `box-shadow:inset 0 0 0 1px ${literalSlot('bd', '#000')}!important`;

const BUTTONS = 'a,button,summary,[role=button],input:is([type=submit],[type=button])';
const FIELDS = 'input,select,textarea';
const TARGETS = `${BUTTONS},${FIELDS}`;
/** So many elements with the same name and classes are looked at, and asked whether they are seen. */
const MAX_ALIKE = 12;
const MAX_ASKED = 60;
/** So many that are not seen are waited for, of each kind and of all. */
const MAX_HIDDEN = 3;
const MAX_AWAITED = 400;
const MAX_HEIGHT = 100;
const MAX_WIDTH = 520;
const MAX_INSIDE = 30;
const MAX_CLASSES = 2000;
/** More rules than that come from classes that change all the time. */
const MAX_RULES = 500;

/** Below this contrast an edge cannot be seen, and a text cannot be read. */
const FAINT_EDGE = 1.35;
const READABLE = 2.5;
/** Chroma of a colour that says something, also after the background role has taken a part of it. */
const STRONG = 0.07;

// ---- what a button looks like ----

type Shape = {
  /** From the button to the box that is seen. */
  path: Element[];
  style: CSSStyleDeclaration;
  fill: Color | null;
  line: Color | null;
};

function lineOf(style: CSSStyleDeclaration): Color | null {
  for (const side of ['top', 'right', 'bottom', 'left']) {
    if (parseFloat(style.getPropertyValue(`border-${side}-width`)) < 0.5) continue;
    const color = parseColor(style.getPropertyValue(`border-${side}-color`));
    if (color && color[3] > 0.1) return color;
  }
  return null;
}

/** Is a ::before or ::after about as large as its element? */
function isCover({ content, width, height }: CSSStyleDeclaration, element: Element): boolean {
  if (content === 'none') return false;
  const box = element.getBoundingClientRect();
  return parseFloat(width) > 0.8 * box.width && parseFloat(height) > 0.8 * box.height;
}

/** The box of a button: itself, or the only element in it. */
function shapeOf(button: Element): Shape | null {
  const path: Element[] = [];
  for (let box: Element | null = button; box && path.length < 3; box = box.firstElementChild) {
    path.push(box);
    for (const part of [null, '::before', '::after']) {
      const style = getComputedStyle(box, part);
      if (part && !isCover(style, box)) continue;
      const [fill, line] = [solid(style.backgroundColor), lineOf(style)];
      if (fill || line || style.backgroundImage !== 'none') return { path, style, fill, line };
    }
    if (box.childElementCount !== 1) return null;
  }
  return null;
}

/** The switches that take our pictures out of a button, or null when it has one that stays. */
function withoutPictures(button: Element): string | null {
  const names = new Set<string>();
  for (const one of [button, ...button.querySelectorAll('*')]) {
    for (const part of [null, '::before', '::after']) {
      const { backgroundImage: image } = getComputedStyle(one, part);
      const own = image.includes('url(') ? picturesIn(image) : [];
      if (!own) return null;
      own.forEach((name) => names.add(name));
    }
  }
  return [...names].map((name) => `;${name}:initial`).join('');
}

/** Does a box go on above or below it, like a tab and its page? */
function isJoined(box: Element, fill: Rgb): boolean {
  const { left, width, top, bottom } = box.getBoundingClientRect();
  return [top - 2, bottom + 2].some((y) => {
    const next = paintAt(left + width / 2, y, box);
    return !!next && contrast(next.rgb, fill) < 1.02;
  });
}

/** Can the edge of a box be seen? `isRinged`: the shadow that it has is the line of ours. */
function hasEdge({ style, fill, line }: Shape, { rgb }: Ground, isRinged: boolean): boolean {
  const isSeen = (color: Color) => contrast(over(color, rgb), rgb) >= FAINT_EDGE;
  if ((fill && isSeen(fill)) || (line && isSeen(line))) return true;
  const shadows = isRinged ? [] : (style.boxShadow.match(COLOR) ?? []);
  return shadows.map(parseColor).some((color) => !!color && color[3] > 0.3 && isSeen(color));
}

// ---- selectors ----

/** The elements with the same name and the same classes, or null. */
function exactly(element: Element): string | null {
  const names = element.getAttribute('class');
  const own = names === null ? ':not([class])' : attribute('class', names);
  return own && own.length <= MAX_CLASSES ? CSS.escape(element.localName) + own : null;
}

/** The elements with the same name and at least the same classes: more can come and go. */
const loosely = ({ localName, classList }: Element) =>
  [localName, ...Array.from(classList).slice(0, 8)].map((name) => CSS.escape(name)).join('.');

/** So many steps up are named in a selector. */
const MAX_STEPS = 4;

/**
 * A selector for an element, from the next one up that has a class or an id. `top`: a container
 * that has the selector `named` and is not left.
 */
function pathTo(element: Element, last: string, top: Element | null = null, named = ''): string {
  const parts = [last];
  let at = real(element).parentElement;
  let isNamed = false;
  while (at && at !== top && !isNamed && parts.length <= MAX_STEPS) {
    // there is only one, and its classes come and go
    if (at === document.body) return ['body', ...parts].join('>');
    const { classList, id, parentElement } = real(at);
    const name = id && !classList.length ? `#${CSS.escape(id)}` : '';
    parts.unshift(loosely(real(at)) + name);
    isNamed = !!name || classList.length > 0;
    at = parentElement;
  }
  return `${named}${!top ? '' : at === top ? '>' : ' '}${parts.join('>')}`;
}

/** The elements like one that has a class or an id, or that are in the same place as it. */
function placeOf(element: Element): string {
  if (element === document.body) return 'body';
  const { classList, id } = real(element);
  if (classList.length) return loosely(real(element));
  const own = loosely(real(element));
  return id ? `${own}#${CSS.escape(id)}` : pathTo(element, own);
}

/** Does a small part stay where it is while the page is scrolled? It comes to lie on everything. */
const isAfloat = (part: Element) =>
  /fixed|sticky/.test(getComputedStyle(part).position) &&
  real(part).getBoundingClientRect().width < innerWidth / 2;

/** The buttons like this one on the same ground, or null. */
function onGround(button: Element, { element: ground }: Ground): string | null {
  if (!ground) return null;
  if (isIn(button, ground)) return pathTo(button, loosely(button), ground, placeOf(ground));
  if (real(ground).getRootNode() !== button.getRootNode()) return pathTo(button, exactly(button)!);
  // it lies on something else as long as the part of the page that it is in has these classes
  let part = button;
  let around = button.parentElement;
  while (around && !isIn(ground, around)) [part, around] = [around, real(around).parentElement];
  const exact = exactly(real(part));
  if (!around || !exact || isAfloat(part)) return null;
  classes.observe(part, { attributeFilter: ['class'] });
  const place = `${placeOf(around)}>${exact}`;
  return part === button ? place : pathTo(button, loosely(button), part, place);
}

// ---- looking ----

/** `isHere`: it is for the buttons on one ground. */
type Choice = { text: string; button: Element; isHere: boolean };
type Look = {
  root: Root;
  /** Selectors that could be for a button, and whether each such button wants its rule. */
  votes: Map<string, boolean>;
  chosen: Map<string, Choice>;
};
/** The colour of the page for a text that has it from outside of its button, by selector. */
const inks = new Map<string, string>();
/** Selectors of rules that made a text hard to read all the same. */
const refused = new Set<string>();

/** Looks at one button, and chooses a rule for it and the ones like it. */
function lookAtButton(button: Element, shape: Shape, { root, votes, chosen }: Look) {
  const [box, boxes, exact] = [shape.path.at(-1)!, shape.path.map(exactly), exactly(button)];
  const { width, height } = box.getBoundingClientRect();
  if (!exact || boxes.includes(null)) return;
  if (height < 8 || height > MAX_HEIGHT || width > MAX_WIDTH) return;
  const { ground, isSeen } = groundOf(button);
  if (!isSeen) wait(button);
  if (ground.isKept === null) return;
  const here = ground.isKept ? onGround(button, ground) : null;
  const same = pathTo(button, exact);
  const ring = `${pathTo(button, boxes.join('>'))}:where(:not(:focus-visible))`;
  const choose = (selector: string | null, text: string | null) => {
    if (!selector || text === null || refused.has(selector)) return;
    chosen.set(selector, { text, button, isHere: selector === here });
  };

  const { fill, style } = shape;
  // every scheme of the page is dark now, so a light one is ours
  const isKept = getComputedStyle(button).colorScheme === 'light';
  const isField = button.matches(FIELDS) && !button.matches(BUTTONS);
  const isLost = !!fill && !hasEdge(shape, ground, root.kept.rules.has(ring));
  const keeps = () => {
    if (isField || button.querySelectorAll('*').length > MAX_INSIDE) return null;
    const switches = withoutPictures(button);
    return switches === null ? null : KEEPS + switches;
  };
  const wasDark = !isKept && isAsBefore([style.backgroundColor], style.color);
  const isTurned = () => isKept || wasDark === false || isLifted(textIn(button)?.ink ?? '');
  const isRinged = isLost && (ground.isKept ? isField || !here : wasDark === true);
  const isStrong = !ground.isKept && !!fill && fill[1] >= STRONG && isTurned();
  if (ground.isKept) {
    const isTab = button.matches('[role=tab]') || (!isKept && fill && isJoined(box, rgbOf(fill)));
    if (!isTab) choose(here, keeps());
  }
  if (isRinged) choose(ring, RING);
  if (isStrong) choose(same, keeps());
  if (here) vote(votes, here, chosen.has(here));
  if (isKept && !ground.isKept) {
    // it was on another ground when it got the rule
    for (const [selector, rule] of root.kept.rules) {
      const isOther = selector !== same && rule.includes(KEEPS) && button.matches(selector);
      if (isOther) vote(votes, selector, false);
    }
  }
  // on a kept ground they do nothing
  if (ground.isKept && !isRinged) return;
  vote(votes, ring, isRinged);
  vote(votes, same, isStrong);
}

const vote = (votes: Map<string, boolean>, selector: string, isWanted: boolean) =>
  votes.set(selector, isWanted && votes.get(selector) !== false);

/** Is everything that a rule for a kept ground is for on one? */
const isAllKept = (root: Root, selector: string) =>
  [...root.node.querySelectorAll(selector)]
    .slice(0, MAX_ASKED)
    .every((one) => !isVisible(one) || isOnKept(one) !== false);

/** Looks at buttons. Gives back the rules that are new. `isAll`: there are no others. */
function lookAt(root: Root, elements: Iterable<Element>, isAll: boolean): Map<string, Choice> {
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
  const all: Look = { root, votes: new Map(), chosen: new Map() };
  const { votes, chosen } = all;
  for (const { shown } of kinds.values()) {
    for (const button of shown) {
      const shape = shapeOf(button);
      // what has the same classes in the same place has none either
      if (!shape) break;
      lookAtButton(button, shape, all);
    }
  }
  if (root.kept.rules.size > MAX_RULES) clearRules(root.kept);
  for (const [selector, isWanted] of votes) {
    if (!isWanted) chosen.delete(selector);
    if (isAll && !chosen.has(selector)) dropRule(root.kept, selector);
  }
  for (const [selector, { text, isHere }] of chosen) {
    const isWrong = isHere && !root.kept.rules.has(selector) && !isAllKept(root, selector);
    if (isWrong) refused.add(selector);
    if (isWrong || !write(root, selector, text, inks.get(selector))) chosen.delete(selector);
  }
  return chosen;
}

/** Adds the rule for a selector, or changes it. False when it is there already. */
function write(root: Root, selector: string, text: string, ink = ''): boolean {
  const { gate } = host!;
  // an element in a button can have a scheme of its own
  const all = text === RING ? selector : `${selector},${selector} *`;
  const rule = gate.wrap('', all, text) + (ink && gate.wrap('', selector, ink));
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
      fill = solid(getComputedStyle(at).backgroundColor);
    }
    return { ink: getComputedStyle(parent).color, ground: rgbOf(fill ?? [0, 0, 0, 1]) };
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

/**
 * Takes back what makes a text unreadable, or gives the text its colour. True when that has to be
 * looked at again. What is done is taken out of `added`.
 */
function check(added: Map<Root, Map<string, Choice>>, isLast: boolean): boolean {
  let isAgain = false;
  freshStyle();
  for (const [root, choices] of added) {
    for (const [selector, { text, button }] of choices) {
      const words = text.startsWith(KEEPS) ? textIn(button) : null;
      const isGood = !words || isReadable(words);
      const ink = isGood || isLast ? '' : inkFor(words);
      if (ink) {
        inks.set(selector, ink);
        isAgain = write(root, selector, text, ink);
        continue;
      }
      choices.delete(selector);
      if (isGood) continue;
      refused.add(selector);
      dropRule(root.kept, selector);
    }
    sheetOf(root.kept);
  }
  return isAgain;
}

/** Roots with new rules, and the sheets that keep everything from moving into them. */
const still = new Set<Root>();
const quiet = new WeakSet<CSSStyleSheet>();
export const isQuiet = (sheet: CSSStyleSheet) => quiet.has(sheet);

const letMove = guard(() => {
  for (const { node } of still) {
    node.adoptedStyleSheets = node.adoptedStyleSheets.filter((sheet) => !quiet.has(sheet));
  }
  still.clear();
});

/**
 * One sheet less can have every style of a page computed again. While a page is loading its own
 * changes take the sheet away on their way.
 */
function letMoveLater() {
  const delay = document.readyState === 'complete' ? 1000 : 4000;
  // a page that animates all the time has no idle time at all
  void scheduler.postTask(letMove, { priority: 'background', delay });
}

/** Shows new rules, without a transition into them. */
function show(added: Map<Root, Map<string, Choice>>) {
  const { gate, adopt } = host!;
  for (const [root, choices] of added) {
    adopt(root);
    const rules = [...choices.keys()].map((selector) =>
      gate.wrap('', `${selector},${selector} *`, 'transition:none!important'),
    );
    if (!rules.length) continue;
    const sheet = ownSheet(rules.join('\n'));
    quiet.add(sheet);
    root.node.adoptedStyleSheets.push(sheet);
    if (!still.size) letMoveLater();
    still.add(root);
  }
  const isKeeping = [...added.values()].some((choices) =>
    [...choices.values()].some(({ text }) => text.startsWith(KEEPS)),
  );
  if (isKeeping && check(added, false)) check(added, true);
}

// ---- when ----

/** What has come since the last look. */
const fresh = new Set<Element>();
/** What the styles were at the last look at everything. */
let looked = '';
let isQueued = false;
/** After a look at everything the page has rest for this many times as long as it took. */
const REST = 20;
let restUntil = 0;
let rest: ReturnType<typeof setTimeout> | undefined;

/** Looks of this document so far, in test builds. */
export const looks = { all: 0, some: 0, ms: 0, longest: 0 };

/** Is there a look to come? */
export const isKeepingLater = () => isQueued || rest !== undefined;

const stamp = () => {
  const sheets = Array.from(host!.roots(), (root) => root.sheets);
  return [work.mirrors, work.edits, currentVersion(), picturesShown(), ...sheets].join();
};

/** The buttons in new elements. */
function* targetsIn(elements: Iterable<Element>, { node }: Root): Generator<Element> {
  for (const element of elements) {
    const plain = real(element);
    if (!plain.isConnected || plain.getRootNode() !== node) continue;
    if (plain.matches(TARGETS)) yield element;
    yield* plain.querySelectorAll(TARGETS);
  }
}

const look = guard(() => {
  isQueued = false;
  if (!host || isCovering()) return;
  const left = restUntil - performance.now();
  const isOld = looked !== stamp();
  const isAll = isOld && left <= 0;
  if (isOld && !isAll) {
    rest ??= setTimeout(() => {
      rest = undefined;
      keepLater();
    }, left);
  }
  const todo = new Map<Root, Set<Element>>();
  for (const root of host.roots()) {
    const targets = isAll ? root.node.querySelectorAll(TARGETS) : targetsIn(fresh, root);
    const all = new Set(targets);
    if (all.size) todo.set(root, all);
  }
  fresh.clear();
  if (isAll) {
    looked = stamp();
    clearTimeout(rest);
    rest = undefined;
  }
  let start = performance.now();
  if (todo.size) {
    freshStyle();
    start = performance.now();
    startLook();
    const added = new Map<Root, Map<string, Choice>>();
    for (const [root, targets] of todo) {
      const rules = lookAt(root, targets, isAll);
      if (rules.size || root.kept.version < 0) added.set(root, rules);
    }
    for (const part of endLook()) classes.observe(part, { attributeFilter: ['class'] });
    show(added);
  }
  const now = performance.now();
  if (isAll) restUntil = now + REST * (now - start);
  if (!__PROBE__) return;
  looks[isAll ? 'all' : 'some']++;
  looks.ms += now - start;
  looks.longest = Math.max(looks.longest, now - start);
  host.done();
});

/** Looks before the next paint, at new elements, or at everything when the styles are others. */
export function keepLater(elements?: Iterable<Element>) {
  if (!host) return;
  for (const element of elements ?? []) fresh.add(element);
  if (isQueued) return;
  isQueued = true;
  requestAnimationFrame(look);
}

/** Looks at everything again: the page has other colours, or shows other parts. */
export function keepAgain() {
  looked = '';
  keepLater();
}

/** Parts of the page whose classes decide what their buttons lie on. */
const classes = new MutationObserver(
  guard((records: MutationRecord[]) => keepLater(records.map(({ target }) => target as Element))),
);

let sight: IntersectionObserver | null = null;
/** Elements that are waited for, or were seen. Each is waited for once. */
let awaited = new WeakSet<Element>();
let count = 0;

/** Has a button looked at when it is in view. */
function wait(button: Element) {
  if (!sight || awaited.has(button) || count >= MAX_AWAITED) return;
  awaited.add(button);
  count++;
  sight.observe(button);
}

/** So much of a button in view that its middle is. */
const IN_VIEW = 0.6;
const onSight = guard((entries: IntersectionObserverEntry[]) => {
  const seen = entries.filter((entry) => entry.intersectionRatio >= IN_VIEW);
  if (!seen.length) return;
  for (const { target } of seen) sight?.unobserve(target);
  count -= seen.length;
  keepLater(seen.map(({ target }) => target));
});

export function startKeeping(engine: Host) {
  host = engine;
  sight = new IntersectionObserver(onSight, { threshold: IN_VIEW });
  keepAgain();
}

export function stopKeeping() {
  if (!host) return;
  host = null;
  sight?.disconnect();
  classes.disconnect();
  clearTimeout(rest);
  sight = null;
  rest = undefined;
  looked = '';
  restUntil = count = 0;
  awaited = new WeakSet();
  for (const all of [fresh, refused, inks, still]) all.clear();
  forgetGrounds();
}
