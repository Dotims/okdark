import type { AuditReply, Status } from '../engine/messages.ts';
import type { Mode, Settings } from '../core/settings/schema.ts';
import type { Page } from './hosts.ts';

/** ok: nothing to do. idle: nothing runs. busy: on its way. alert: needs a look. */
export type Tone = 'ok' | 'idle' | 'busy' | 'alert';
export type Line = { tone: Tone; text: string; action?: 'reload' | 'flag' };

export const num = (n: number) => n.toLocaleString('en-US');

export const count = (n: number, one: string, many = `${one}s`) =>
  `${num(n)} ${n === 1 ? one : many}`;

export const totalSheets = ({ counts }: Status) =>
  counts.ok + counts.empty + counts.pending + counts.failed;

type Input = {
  page: Page;
  settings: Settings;
  /** What the settings ask for on this host, see decide(). */
  mode: Mode;
  systemDark: boolean;
  /** undefined: no answer yet. null: nothing in the tab answers. */
  status: Status | null | undefined;
  /** The page was asked for long enough and still has the old mode. */
  stuck?: boolean;
};

/** The state of the page in one line of words. */
export function statusLine({ page, settings, mode, systemDark, status, stuck }: Input): Line {
  if (!settings.enabled) return { tone: 'idle', text: 'Off on every site' };
  if (page.kind === 'closed') {
    return { tone: 'idle', text: 'Chrome runs no extensions on this page' };
  }
  if (settings.onlyWhenSystemDark && !systemDark) {
    return { tone: 'idle', text: 'Off while the system is light' };
  }
  if (mode === 'off') return { tone: 'idle', text: 'The page keeps its own colours' };
  if (status === undefined) return { tone: 'busy', text: 'Asking the page' };
  if (status === null) {
    return { tone: 'alert', text: 'Not running in this tab yet', action: 'reload' };
  }
  if (status.chromeFlag) {
    return { tone: 'alert', text: 'Chrome darkens this page, okdark waits', action: 'flag' };
  }
  if (status.rival) {
    return { tone: 'alert', text: 'Dark Reader is on here too, use only one of them' };
  }
  if (status.gaveUp) {
    return { tone: 'alert', text: 'Stopped after errors, the page has its own colours back' };
  }
  if (status.mode !== mode) {
    return stuck
      ? { tone: 'alert', text: 'The page has not changed', action: 'reload' }
      : { tone: 'busy', text: 'Switching over' };
  }
  if (mode === 'invert') return { tone: 'ok', text: 'The whole page is inverted' };
  if (status.native) return { tone: 'ok', text: 'Dark by itself, left as it is' };
  return coverage(status);
}

function coverage(status: Status): Line {
  const { failed, pending, lost, unscoped, unclosed } = status.counts;
  const total = totalSheets(status);
  const rules = lost + unscoped + unclosed;
  const problems: string[] = [];
  if (failed > 0) {
    problems.push(`${num(failed)} of ${count(total, 'style sheet')} could not be read`);
  }
  if (rules > 0) {
    problems.push(count(rules, 'rule keeps its own colours', 'rules keep their own colours'));
  }
  if (problems.length > 0) return { tone: 'alert', text: problems.join(', ') };
  if (status.degraded) return { tone: 'alert', text: 'Part of the page keeps its own colours' };
  if (pending > 0) {
    return { tone: 'busy', text: `Reading ${num(pending)} of ${count(total, 'style sheet')}` };
  }
  if (total === 0) return { tone: 'ok', text: 'No style sheets on this page' };
  return {
    tone: 'ok',
    text: `${count(total, 'style sheet')}, ${total === 1 ? 'fine' : 'all fine'}`,
  };
}

/** The answer of "Check this page". null: the page did not answer. */
export function auditLine(audit: AuditReply | null): Line {
  if (!audit) return { tone: 'alert', text: 'The page did not answer' };
  const { samples, below3, worse } = audit;
  if (samples === 0) return { tone: 'idle', text: 'No text in view' };
  return {
    tone: below3 + worse > 0 ? 'alert' : 'ok',
    text: `${num(below3)} of ${count(samples, 'text')} hard to read, ${num(worse)} worse than before`,
  };
}
