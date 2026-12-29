import { useEffect, useLayoutEffect, useState } from 'react';
import type { FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, SyntheticEvent } from 'react';
import { createMachine } from './machine.ts';
import type { Places } from './machine.ts';

/** The things that have a mass. They follow the settings, and shake when the power comes on. */
export function useMachine({ mark, lever, face }: Places, on: boolean) {
  const [machine] = useState(() => createMachine({ mark, lever, face }));
  useLayoutEffect(() => machine.follow({ mark, lever, face }), [machine, mark, lever, face]);
  useEffect(() => {
    if (on) machine.kick();
  }, [machine, on]);
  return machine;
}

/** A part of the drawing was taken: the keys go to its input now, and the first of them brings the ring. */
export function giveKeys(input: HTMLInputElement) {
  input.focus({ preventScroll: true, focusVisible: false });
  input.addEventListener('keydown', showRing, { once: true });
}

function showRing(this: HTMLInputElement) {
  this.blur();
  this.focus({ preventScroll: true, focusVisible: true });
}

/** Without it the browser takes the keys away again, because the part itself cannot have them. */
export const keepKeys = { onMouseDown: (event: MouseEvent) => event.preventDefault() };

const partOf = ({ target }: SyntheticEvent) =>
  (target as Element).closest<HTMLElement>('[data-part]')?.dataset.part ?? null;

/** What is under the mouse and what is pressed: the drawing lies below the controls and shows it. */
export function useHands() {
  const [over, setOver] = useState<string | null>(null);
  const [down, setDown] = useState<string | null>(null);
  const release = () => setDown(null);
  return {
    over,
    down,
    setOver,
    hands: {
      onPointerOver(event: PointerEvent) {
        setOver(event.pointerType === 'mouse' ? partOf(event) : null);
      },
      onPointerOut: release,
      onPointerLeave: () => setOver(null),
      onPointerDown: (event: PointerEvent) => setDown(partOf(event)),
      onPointerUp: release,
      onKeyDown(event: KeyboardEvent) {
        if (event.key === ' ' || event.key === 'Enter') setDown(partOf(event));
      },
      onKeyUp: release,
      onBlur: (_event: FocusEvent) => release(),
    },
  };
}
