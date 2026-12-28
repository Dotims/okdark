import { describe, expect, it } from 'vitest';
import { parseColor } from '../../../src/core/color/parse.ts';
import {
  iconRoles,
  isDark,
  isPale,
  isPicture,
  isVivid,
  otherPaints,
} from '../../../src/core/rewrite/paints.ts';

const color = (text: string) => parseColor(text)!;

describe('kinds of paints', () => {
  it.each([
    ['#fff', 'pale'],
    ['#eef0f4', 'pale'],
    ['#ffffff80', 'pale'],
    ['#ffffff66', ''],
    ['#ffe9b8', ''],
    ['#e4572e', 'vivid'],
    ['#34c759', 'vivid'],
    ['#000', 'dark'],
    ['#1c5fa8', 'dark'],
    ['#00000012', ''],
    ['#9aa0a6', ''],
  ])('%s is %s', (text, kind) => {
    const kinds = { pale: isPale, vivid: isVivid, dark: isDark };
    const found = Object.entries(kinds).filter(([, is]) => is(color(text)));
    expect(found.map(([name]) => name).join()).toBe(kind);
  });

  it('a picture has more than 3 colours that are not vivid', () => {
    const picture = ['#123', '#fff', '#8a9a86', '#efe6d8'];
    expect(isPicture(picture.map(color))).toBe(true);
    expect(isPicture(['#123', '#fff', '#8a9a86', '#e4572e', '#34c759'].map(color))).toBe(false);
  });
});

describe('iconRoles', () => {
  const roles = (paints: string[], black = false, onInk = false) =>
    paints.map(color).map(iconRoles(paints.map(color), black, onInk));

  it('one paint is ink, also a vivid one', () => {
    for (const paint of ['#333', '#fff', '#0d6efd']) expect(roles([paint])).toEqual(['fg']);
  });

  it('a pale paint beside a dark one goes dark', () => {
    expect(roles(['#333', '#fff'])).toEqual(['fg', 'bg']);
    expect(roles(['#fff'], true)).toEqual(['bg']);
    expect(roles(['#e4572e', '#fff'])).toEqual([null, 'fg']);
  });

  it('on a surface in the colour of the text a pale paint goes dark', () => {
    expect(roles(['#fff'], false, true)).toEqual(['bg']);
  });
});

describe('otherPaints', () => {
  it.each([
    ['fill', '#fff', [['--dm--flip', 'bg']]],
    ['stroke', '#fff', [['--dm--flip', 'bd']]],
    ['fill', '#e4572e', [['--dm--mixed', null]]],
    ['stroke', '#e4572e', [['--dm--mixed', null]]],
    ['stroke', '#333', [['--dm--line', null]]],
    ['fill', '#1c5fa8', [['--dm--keep', null]]],
    ['stop-color', '#333', [['--dm--keep', null]]],
    // prettier-ignore
    ['fill', '#333', [['--dm--keep', null], ['--dm--bar', 'bd']]],
  ])('%s %s', (property, text, expected) =>
    expect(otherPaints(property, color(text))).toEqual(expected),
  );
});
