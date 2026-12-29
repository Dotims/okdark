import type { Mode } from '../core/settings/schema.ts';
import type { Status } from '../engine/messages.ts';
import type { Page } from './hosts.ts';

export type Versions = { extension: string; chrome: string };

type Input = { versions: Versions; page: Page; mode: Mode; status: Status | null };

const yes = (value: boolean) => (value ? 'yes' : 'no');

/** Text of "Copy report": what is needed to look into a broken page, and no address or content. */
export function reportText({ versions, page, mode, status }: Input): string {
  const lines: [string, string | number][] = [
    ['okdark', versions.extension],
    ['Chrome', versions.chrome],
    ['Site', page.kind === 'site' ? page.host : page.kind],
    ['Mode', mode],
  ];
  if (!status) lines.push(['Engine', 'no answer']);
  else {
    lines.push(
      ['Engine mode', status.mode],
      ['Verdict', status.verdict ?? 'none'],
      ['Left as it is', yes(status.native)],
      ['Chrome force dark', yes(status.chromeFlag)],
      ['Dark Reader too', yes(status.rival)],
      ['Degraded', yes(status.degraded)],
      ['Gave up', yes(status.gaveUp)],
      ...Object.entries(status.counts),
    );
  }
  return lines.map(([name, value]) => `${name}: ${value}`).join('\n');
}
