import { box, cls } from '../draw.ts';
import { KEYS, PLATE } from './layout.ts';

export type Key = { id: string; label: string; disabled?: boolean; run: () => void };

/** The left edge and the width of every key. A groove of 2 px runs between them. */
const PLACES = [
  [0, 148],
  [150, 118],
  [270, 90],
] as const;

type DrawingProps = { keys: readonly Key[]; over: string | null; down: string | null };

export function KeysDrawing({ keys, over, down }: DrawingProps) {
  const { y, h } = KEYS;
  return (
    <>
      <path className="shade" d={`M0 ${y - 2}h${PLATE.w}v${h + 2}H0z`} />
      {keys.map(({ id, label, disabled }, i) => {
        const [x, w] = PLACES[i]!;
        const text = (
          <text x={w / 2} y="28.5" textAnchor="middle">
            {label}
          </text>
        );
        // what cannot be used is no key, only words on the plate
        if (disabled) {
          return (
            <g key={id} transform={`translate(${x} ${y})`}>
              <path className="plate" d={`M0 -2h${w}v${h + 2}H0z`} />
              {text}
            </g>
          );
        }
        return (
          // a key moves in its hole, which cuts it off
          <svg
            key={id}
            className={cls('key', over === id && 'over', down === id && 'down')}
            x={x}
            y={y}
            width={w}
            height={h}
          >
            <g>
              <path className="plate" d={`M0 0h${w}v${h}H0z`} />
              <path className="edge" d={`M0 0h${w}v1H1v${h - 1}H0z`} />
              {text}
            </g>
          </svg>
        );
      })}
    </>
  );
}

export function KeyControls({ keys }: { keys: readonly Key[] }) {
  return (
    <nav aria-label="This page">
      {keys.map(({ id, label, disabled, run }, i) => {
        const [x, w] = PLACES[i]!;
        return (
          <button
            key={id}
            type="button"
            className="hit"
            style={box(x, KEYS.y, w, KEYS.h)}
            aria-label={label}
            data-part={id}
            disabled={disabled}
            onClick={run}
          />
        );
      })}
    </nav>
  );
}
