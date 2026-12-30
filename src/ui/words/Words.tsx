import type { CSSProperties } from 'react';
import { LAST } from '../scale.ts';
import { Pen } from './Pen.tsx';
import type { Sign } from './pen.ts';
import { sweep } from './paper.ts';
import './words.css';

type Props = {
  /** What gets dark or stays light. */
  label: string;
  dark: boolean;
  /** What the pen says about it. null: nothing yet, void: never. */
  sign: Sign | 'void' | null;
  /** The mark of the scale that the dark has. */
  mark: number;
  /** The page is dark by itself: then the other choice is not a light one. */
  own?: boolean;
  disabled?: boolean;
  onDark: (dark: boolean) => void;
};

/** Heavy is dark, thin is light. The chosen word has a sign beside it, so that it reads "ok dark". */
export function Words({ label, dark, sign, mark, own, disabled, onDark }: Props) {
  const pick = (next: boolean) => sweep(next ? 'down' : 'up', () => onDark(next));
  const words = [
    { is: true, text: 'dark' },
    { is: false, text: own ? 'as is' : 'light' },
  ];
  return (
    <div
      className="words"
      role="radiogroup"
      aria-label={label}
      data-void={sign === 'void' || undefined}
      style={{ '--dark': mark / LAST } as CSSProperties}
    >
      {words.map(({ is, text }) => (
        <label key={String(is)} data-dark={is || undefined}>
          <input
            type="radio"
            name="words"
            aria-label={text}
            checked={is === dark}
            disabled={disabled}
            onChange={() => pick(is)}
          />
          {text}
        </label>
      ))}
      {sign && sign !== 'void' && <Pen sign={sign} at={dark ? 'dark' : 'light'} />}
    </div>
  );
}
