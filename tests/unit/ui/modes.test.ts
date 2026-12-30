import { expect, it } from 'vitest';
import { defaultMode, listedMode, reachOf } from '../../../src/ui/modes.ts';

it('putting a site on the list always changes what happens on it', () => {
  expect(defaultMode('off-list')).toBe('smart');
  expect(listedMode('off-list')).toBe('off');
  expect(defaultMode('on-list')).toBe('off');
  expect(listedMode('on-list')).toBe('smart');
});

it('the main switch is about every site only where every site goes dark', () => {
  expect(reachOf('off-list')).toBe('every site');
  expect(reachOf('on-list')).toBe('chosen sites');
});
