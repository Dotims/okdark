import './rocker.css';

/**
 * A switch that rocks, 62 by 36 px. The half that is pressed is level with the frame. The other one
 * stands up: on the right it turns to the light, on the left away from it.
 */
export function RockerDrawing({ on }: { on: boolean }) {
  return (
    <g className="rocker" data-on={on || undefined}>
      <rect className="edge" x="1.2" y="1.2" width="62" height="36" rx="4" />
      <path className="shade right" d="M31 3h28l6 6v28a2 2 0 0 1-2 2H37z" />
      <path className="shade left" d="M3 33h28l6 6H9z" />
      <rect className="hole" width="62" height="36" rx="4" />
      <path className="left" d="M31 3v30H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z" />
      <path className="right" d="M31 3h26a2 2 0 0 1 2 2v26a2 2 0 0 1-2 2H31z" />
      <path className="rim" d="M31 3h26q1 0 .5 1.5H31z" />
      <path className="end" d="M59 4.5V31a2 2 0 0 1-2 2H31v-1.5h25.4a1.1 1.1 0 0 0 1.1-1.1V4.5z" />
      <path className="sign left" d="M17 12v12" />
      <circle className="sign right" cx="45" cy="18" r="5.6" />
    </g>
  );
}
