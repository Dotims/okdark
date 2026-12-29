import { Fragment, memo, useState } from 'react';
import { MODES } from '../../modes.ts';
import type { RowActions, SiteRow } from '../../site-list.ts';
import { Key } from '../Key.tsx';
import { Toggle } from './Toggle.tsx';

const LEAN = { smart: -1, invert: 0, off: 1 } as const;
/** Shorter names fit in one line everywhere, so they need no places to break. */
const LONG = 24;

type Props = SiteRow & { actions: RowActions };

/** One site: its lever, the key that takes it off the list, and its name. */
export const SiteItem = memo(function SiteItem({ host, mode, note, was, fresh, actions }: Props) {
  // Only after an undo does the focus belong to a button that comes back.
  const [back, setBack] = useState(false);
  const parts = host.length > LONG ? host.split(/(?<=[.-])/) : [host];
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
          {parts.map((part, i) => (
            <Fragment key={i}>
              {part}
              {i < parts.length - 1 && <wbr />}
            </Fragment>
          ))}
        </span>
        {note && <span className="note">{note}</span>}
      </p>
    </li>
  );
});
