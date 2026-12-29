import { Mark } from '../Mark.tsx';
import { DISPLAY, PLATE } from './layout.ts';

/** The plate itself: the grooves around the display, and the logo cut into it. */
export function PlateDrawing({ on }: { on: boolean }) {
  const { w, h } = DISPLAY;
  return (
    <>
      <path className="plate" d={`M0 0h${PLATE.w}v${PLATE.h}H0z`} />
      <path className="shade" d={`M0 ${h}h${PLATE.w}v1H0zM${w} 0h1v${h}h-1z`} />
      <path className="edge" d={`M0 ${h + 1}h${PLATE.w}v1H0zM${w + 1} 0h1v${h}h-1z`} />
      <Mark on={on} x={20} y={h + 18} />
    </>
  );
}
