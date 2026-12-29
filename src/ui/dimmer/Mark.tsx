import { BARS, dial } from './mark.ts';
import './mark.css';

type Props = { on: boolean; size?: number; x?: number; y?: number };

/** The logo, in the colour of the text around it. Switched off, the marks of its scale fall down. */
export function Mark({ on, size = 32, x, y }: Props) {
  return (
    <svg
      className="logo"
      data-on={on || undefined}
      x={x}
      y={y}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d={dial()} />
      {BARS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
