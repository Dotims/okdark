import { DEFAULTS } from '../../src/core/color/roles.ts';
import { newMemo } from '../../src/core/rewrite/declarations.ts';
import { makeRender } from '../../src/core/template/slots.ts';
import { makeJudge } from '../../src/engine/judge.ts';
import { startWalk, type Template, type Walk } from '../../src/engine/walker.ts';

// A sheet whose source text comes only after it was walked. What the second round writes must be
// what a new walk of the whole sheet writes, which knows the text and all names from the start.

const render = makeRender(DEFAULTS, { keeps: true });
const judge = makeJudge();

/** As in a page: in slices. */
function finish(walk: Walk): Template {
  let template: Template | null = null;
  while (!template) template = walk.run(0);
  return template;
}

const textOf = ({ head, parts, levels }: Template) =>
  head + parts.join('') + JSON.stringify([...levels]);

window.__dmRecover = (css: string) => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  const memo = newMemo();
  const start = (source: () => string | null) =>
    startWalk(
      { rules: sheet.cssRules, base: document.baseURI, source },
      { judge, render, memo, open: () => null },
    );
  let known: string | null = null;
  const walk = start(() => known);
  const template = finish(walk);
  const first = textOf(template);
  const { lost, rules } = template.stats;
  known = css;
  const whole = finish(start(() => css));
  const again = walk.recover();
  const after = finish(walk);
  return {
    first,
    after: textOf(after),
    whole: textOf(whole),
    lost: [lost, after.stats.lost, whole.stats.lost],
    rules: [rules, after.stats.rules, whole.stats.rules],
    again,
  };
};
