import { Fragment, memo, useState } from 'react';
import { partsOf } from '../../hosts.ts';
import { MODES } from '../../modes.ts';
import type { RowActions, SiteRow } from '../../site-list.ts';
import { Choice } from '../Choice.tsx';

type Props = SiteRow & { actions: RowActions };

/** One site and how it is. What else it could be shows when a hand or the keys come to it. */
export const SiteItem = memo(function SiteItem({ host, mode, note, was, fresh, actions }: Props) {
  // Only after an undo does the focus belong to a button that comes back.
  const [back, setBack] = useState(false);
  return (
    <li data-host={host} data-gone={was ? '' : undefined} data-fresh={fresh || undefined}>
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
      {was ? (
        <button
          type="button"
          className="undo"
          aria-label={`Undo removing ${host}`}
          autoFocus
          onClick={() => {
            setBack(true);
            actions.put(host, was);
          }}
        >
          undo
        </button>
      ) : (
        <>
          <Choice
            label={host}
            name={`mode-${host}`}
            of={MODES}
            value={mode}
            onPick={(value) => actions.put(host, { mode: value })}
          />
          <button
            type="button"
            className="remove"
            aria-label={`Remove ${host}`}
            autoFocus={back}
            onClick={() => actions.remove(host)}
          >
            remove
          </button>
        </>
      )}
    </li>
  );
});
