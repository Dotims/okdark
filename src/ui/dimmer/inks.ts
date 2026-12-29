import { contrast, rgbOf } from '../../core/color/contrast.ts';
import { parseColor } from '../../core/color/parse.ts';
import { literalOut } from '../../core/color/roles.ts';
import type { Params } from '../../core/color/roles.ts';

const bytes = (color: string) => rgbOf(parseColor(color)!);

/** Black and dark grey text of a white page. The grey is given up where it could not be read. */
export function inksOf(params: Params, ground: string) {
  const [ink, quiet] = ['#000', '#222'].map((color) => literalOut(color, 'fg', params)!);
  return { ink: ink!, quiet: contrast(bytes(ground), bytes(quiet!)) < 4.5 ? ink! : quiet! };
}
