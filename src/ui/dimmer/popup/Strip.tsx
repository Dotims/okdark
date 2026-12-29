import { useState } from 'react';
import { box, cls } from '../draw.ts';
import { Key } from '../Key.tsx';
import { DISPLAY, PLATE, STRIP } from './layout.ts';

export type StripKey = { label: string; title?: string | undefined; run: () => void };

const text = (keys: readonly StripKey[]) => keys.map(({ label }) => label).join();

/** Keys that come up out of the seam under the display when there is something to decide. */
export function Strip({ side, keys }: { side: 'left' | 'right'; keys: readonly StripKey[] }) {
  // On the way down they still say what they said.
  const [kept, setKept] = useState(keys);
  if (keys.length > 0 && text(keys) !== text(kept)) setKept(keys);
  const shown = keys.length > 0 ? keys : kept;
  const left = side === 'left' ? 0 : DISPLAY.w + 2;
  const width = side === 'left' ? DISPLAY.w : PLATE.w - left;
  return (
    <div
      className={cls('strip', keys.length === 0 && 'down')}
      style={box(left, DISPLAY.h - STRIP.h, width, STRIP.h)}
    >
      {shown.map(({ label, title, run }) => (
        <Key key={label} title={title} onClick={run}>
          {label}
        </Key>
      ))}
    </div>
  );
}
