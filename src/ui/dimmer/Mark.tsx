import { BARS, dial } from './mark.ts';
import './mark.css';

/** The logo, in the colour of the text around it. Switched off, the marks of its scale fall down. */
export function Mark({ on, size = 32 }: { on: boolean; size?: number }) {
  return (
    <svg
      className="logo"
      data-on={on || undefined}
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
