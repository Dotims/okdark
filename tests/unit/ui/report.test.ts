import { expect, it } from 'vitest';
import type { Status } from '../../../src/engine/messages.ts';
import { pageOf } from '../../../src/ui/hosts.ts';
import { reportText } from '../../../src/ui/report.ts';

const versions = { extension: '0.1.0', chrome: '161.0.8219.4' };
const page = pageOf('https://docs.example.com/private/42?token=abc#part');
const status: Status = {
  mode: 'smart',
  native: false,
  verdict: 'light',
  chromeFlag: false,
  rival: false,
  degraded: true,
  gaveUp: false,
  counts: {
    ok: 11,
    empty: 1,
    pending: 0,
    failed: 2,
    lost: 31,
    unscoped: 0,
    unclosed: 0,
    asked: 3,
    rules: 2140,
    roots: 1,
    mirrorChars: 48210,
    errors: 0,
  },
};

it('holds the versions, the host, the mode, the verdict and every counter', () => {
  expect(reportText({ versions, page, mode: 'smart', status })).toBe(
    [
      'okdark: 0.1.0',
      'Chrome: 161.0.8219.4',
      'Site: docs.example.com',
      'Mode: smart',
      'Engine mode: smart',
      'Verdict: light',
      'Left as it is: no',
      'Chrome force dark: no',
      'Dark Reader too: no',
      'Degraded: yes',
      'Gave up: no',
      'ok: 11',
      'empty: 1',
      'pending: 0',
      'failed: 2',
      'lost: 31',
      'unscoped: 0',
      'unclosed: 0',
      'asked: 3',
      'rules: 2140',
      'roots: 1',
      'mirrorChars: 48210',
      'errors: 0',
    ].join('\n'),
  );
});

it('says when nothing answered', () => {
  expect(reportText({ versions, page: { kind: 'closed' }, mode: 'off', status: null })).toBe(
    'okdark: 0.1.0\nChrome: 161.0.8219.4\nSite: closed\nMode: off\nEngine: no answer',
  );
});
