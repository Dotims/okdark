import { Fragment } from 'react';
import { shortHost } from '../../hosts.ts';
import type { Line } from '../../status-text.ts';

export type Title = {
  /** The name of the site, or words where there is none. */
  host: string;
  /** The host whose rule the lever sets. The rest of the name is dimmed. */
  owner: string;
  rule: string | null;
};

type Props = { title: Title; line: Line; ghost?: boolean };

const LONGEST = 60;

/**
 * The words on one face of the display. The faces out of sight carry ghosts: drawn by the style
 * sheet, so that every word is in the document once.
 */
export function Words({ title: { host, owner, rule }, line, ghost = false }: Props) {
  const say = (text: string) => (ghost ? { 'data-text': text } : { children: text });
  const parts = shortHost(host, LONGEST).split(/(?<=[.-])/);
  const own = owner.split(/(?<=[.-])/).length;
  const Name = ghost ? 'p' : 'h1';
  return (
    <>
      <div className="head">
        <Name className="host" title={host}>
          {parts.map((part, i) => (
            <Fragment key={i}>
              <span data-sub={i < parts.length - own || undefined} {...say(part)} />
              <wbr />
            </Fragment>
          ))}
        </Name>
        {rule && <p className="scope" {...say(rule)} />}
      </div>
      <div role={ghost ? undefined : 'status'} className="foot">
        <p className="status" data-tone={line.tone}>
          <span className="flag" />
          <span>
            {line.text.split(/(\d[\d,]*\d|\d)/).map((part, i) => {
              const Part = i % 2 ? 'b' : 'span';
              return part && <Part key={i} {...say(part)} />;
            })}
          </span>
        </p>
      </div>
    </>
  );
}
