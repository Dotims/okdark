import { lune } from './draw.ts';

/** The round face of a knob with the light on its rim. */
export function Disc({ r, rim }: { r: number; rim: number }) {
  return (
    <>
      <circle className="knob" r={r} />
      <path className="knob-lit" d={lune(r, rim)} />
      <path className="knob-dim" d={lune(r, -rim)} />
    </>
  );
}
