import { Fragment, memo, useState } from 'react';
import { partsOf } from '../../hosts.ts';
import { MODES } from '../../modes.ts';
import type { RowActions, SiteRow } from '../../site-list.ts';
import { Key } from '../Key.tsx';
import { Toggle } from './Toggle.tsx';

const LEAN = { smart: -1, invert: 0, off: 1 } as const;

type Props = SiteRow & { actions: RowActions };

/** One site: its lever, the key that takes it off the list, and its name. */
export const SiteItem = memo(function SiteItem({ host, mode, note, was, fresh, actions }: Props) {
  // Only after an undo does the focus belong to a button that comes back.
  const [back, setBack] = useState(false);
  return (
    <li data-host={host} data-gone={was ? '' : undefined} data-fresh={fresh || undefined}>
      {was ? (
        <Key
          aria-label={`Undo removing ${host}`}
          autoFocus
          onClick={() => {
            setBack(true);
            actions.put(host, was);
          }}
        >
          Undo
        </Key>
      ) : (
        <>
          <span className="hit lever" role="radiogroup" aria-label={host}>
            <Toggle at={LEAN[mode]} />
            {MODES.map(({ value, label }) => (
              <input
                key={value}
                type="radio"
                name={`mode-${host}`}
                aria-label={label}
                title={label}
                checked={value === mode}
                onChange={() => actions.put(host, { mode: value })}
              />
            ))}
          </span>
          <button
            type="button"
            className="remove"
            aria-label={`Remove ${host}`}
            autoFocus={back}
            onClick={() => actions.remove(host)}
          >
            ×
          </button>
        </>
      )}
      <p>
        <span className="host">
          {partsOf(host).map((part, i) => (
            <Fragment key={i}>
              {i > 0 && <wbr />}
              {part}
            </Fragment>
          ))}
        </span>
        {note && <span className="note">{note}</span>}
      </p>
    </li>
  );
});
