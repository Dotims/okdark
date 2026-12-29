import { DEFAULTS } from '../../src/core/color/roles.ts';
import { newMemo } from '../../src/core/rewrite/declarations.ts';
import { makeRender } from '../../src/core/template/slots.ts';
import { makeJudge } from '../../src/engine/judge.ts';
import { startLive } from '../../src/engine/live.ts';
import { type Content, mirrorText, type Template, walk } from '../../src/engine/walker.ts';

// Random edits of one style sheet. After each step the mirror that was kept up to date rule by
// rule must be the mirror that a fresh walk gives.

type Result = { steps: number; rewritten: number; walked: number; rules: number; wrong: string[] };

const render = makeRender(DEFAULTS, { keeps: true });
const judge = makeJudge();
const options = { judge, render, memo: newMemo(), open: () => null };

window.__dmLive = (seed: number, sheets: number, steps: number, isBroken = false): Result => {
  const random = (n: number) => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((seed / 0x80000000) * n);
  };
  const pick = <T>(list: T[]) => list[random(list.length)]!;
  const NAMES = ['.a', '.b', '.c', '.a .x', '.b > .y', '.a:hover', '.c .x .y'];
  const SURFACES = ['#000', '#fff', '#0d6efd', 'var(--s)', 'rgba(0, 0, 0, .5)'];
  const LINES = ['#fff', '#000', '#ddd', 'var(--s)', 'var(--l)', '#0d6efd'];
  const BLOCKS = [
    () => `${pick(NAMES)}{background-color:${pick(SURFACES)}}`,
    () => `${pick(NAMES)}{background-color:${pick(SURFACES)};color:#333}`,
    () => `${pick(NAMES)}{border-top-color:${pick(LINES)}}`,
    () => `${pick(NAMES)}::before{border:6px solid ${pick(LINES)}}`,
    () => `${pick(NAMES)} .z{height:1px;background-color:${pick(LINES)}}`,
    () => `${pick(NAMES)}{display:block}`,
    () => `${pick(NAMES)},${pick(NAMES)}{outline-color:${pick(LINES)}}`,
  ];
  const style = () => pick(BLOCKS)();
  const GROUPS = [
    '@media screen',
    '@media (min-width: 1px)',
    '@supports (display: grid)',
    '@layer q',
  ];
  const rule = (): string => {
    if (random(5)) return style();
    return `${pick(GROUPS)}{${style()}${style()}${random(3) ? '' : rule()}}`;
  };

  const result: Result = { steps: 0, rewritten: 0, walked: 0, rules: 0, wrong: [] };
  for (let s = 0; s < sheets; s++) {
    const sheet = new CSSStyleSheet();
    for (let i = random(12); i > 0; i--)
      sheet.insertRule(rule(), random(sheet.cssRules.length + 1));
    const content = (): Content => ({ rules: sheet.cssRules, base: document.baseURI });
    const text = (template: Template) => render(mirrorText(template, '', judge));
    const live = startLive(content(), options);
    const template = live.run()!;
    const mirror = new CSSStyleSheet();
    mirror.replaceSync(text(template));

    for (let step = 0; step < steps; step++) {
      let groups = false;
      for (let n = 1 + random(4); n > 0; n--) {
        const { length } = sheet.cssRules;
        const at = random(length);
        const group = sheet.cssRules[at];
        const isStyle = group instanceof CSSStyleRule;
        if (random(3) === 0 && length) sheet.deleteRule(at);
        else if (group && 'insertRule' in group && (!isStyle || random(4) === 0)) {
          groups = true;
          const inner = group as CSSGroupingRule;
          const end = inner.cssRules.length;
          if (random(2) && end) inner.deleteRule(random(end));
          else inner.insertRule(isStyle ? `&.n ${style()}` : style(), random(end + 1));
        } else sheet.insertRule(rule(), random(2) ? length : random(length + 1));
      }
      live.update(Array.from(sheet.cssRules), isBroken ? false : groups);
      if (!live.replay(mirror, render)) {
        result.rewritten++;
        mirror.replaceSync(text(template));
      }
      const fresh = new CSSStyleSheet();
      const again = walk(content(), options);
      fresh.replaceSync(text(again));
      const show = (one: CSSStyleSheet) => Array.from(one.cssRules, (r) => r.cssText).join('\n');
      result.steps++;
      result.rules += again.stats.rules;
      if (show(mirror) === show(fresh) && text(template) === text(again)) continue;
      result.wrong.push(`sheet ${s} step ${step}: ${show(mirror)}\n--- fresh ---\n${show(fresh)}`);
      break;
    }
    result.walked += template.stats.rules;
  }
  return result;
};
