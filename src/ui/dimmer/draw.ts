// The language of the drawing: one light from the top left at 45 degrees. What stands out is lit
// there and throws a hard shadow to the lower right, what is sunk has it the other way round.

const n = (x: number) => +x.toFixed(2);

/** A point on a circle around 0. Angles in degrees run clockwise from the top. */
export const at = (r: number, angle: number): [x: number, y: number] => [
  n(r * Math.sin((angle * Math.PI) / 180)),
  n(-r * Math.cos((angle * Math.PI) / 180)),
];
export const point = (r: number, angle: number) => at(r, angle).join(' ');

/** The part of a circle that a copy of it leaves free when it moves along the light by d. */
export function lune(r: number, d: number) {
  const h = Math.sqrt(r * r - (d * d) / 2) / Math.SQRT2;
  const [a, b] = [`${n(d / 2 + h)} ${n(d / 2 - h)}`, `${n(d / 2 - h)} ${n(d / 2 + h)}`];
  return `M${a}A${r} ${r} 0 1 ${d > 0 ? 0 : 1} ${b}A${r} ${r} 0 0 ${d > 0 ? 1 : 0} ${a}Z`;
}

/** The shadow of a cylinder: its circle swept along the light. */
export function swept(r: number, d: number) {
  const k = n(r / Math.SQRT2);
  return `M${k} ${-k}L${k + d} ${-k + d}A${r} ${r} 0 0 1 ${-k + d} ${k + d}L${-k} ${k}Z`;
}

/** A piece of a ring. The gap to its neighbours has the same width all the way. */
export function segment(inner: number, outer: number, angle: number, step: number, gap: number) {
  const half = (r: number) => step / 2 - (Math.asin(gap / 2 / r) * 180) / Math.PI;
  const [p, q] = [half(inner), half(outer)];
  const out = `M${point(outer, angle - q)}A${outer} ${outer} 0 0 1 ${point(outer, angle + q)}`;
  return `${out}L${point(inner, angle + p)}A${inner} ${inner} 0 0 0 ${point(inner, angle - p)}Z`;
}

/** The place of a control over its drawing. */
export const box = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  width,
  height,
});

export const cls = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(' ');
