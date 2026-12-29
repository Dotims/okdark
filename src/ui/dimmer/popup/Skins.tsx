import { type ReactNode, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { isCalm } from '../calm.ts';
import { PLATE } from './layout.ts';

export type Material = 'smart' | 'invert' | 'off' | 'dead';
/** Where a new material comes from, and how long it takes to cover the plate. */
export type Source = { x: number; y: number; ms: number };

type Layer = { id: number; material: Material; from: Source | null };
type Props = {
  material: Material;
  sourceOf: (old: Material, next: Material) => Source;
  draw: (material: Material) => ReactNode;
};

/** The whole faceplate in one material. A new one runs over it from the part that was touched. */
export function Skins({ material, sourceOf, draw }: Props) {
  const [layers, setLayers] = useState<Layer[]>([{ id: 0, material, from: null }]);
  const top = layers.at(-1)!;
  if (top.material !== material) {
    setLayers([...layers, { id: top.id + 1, material, from: sourceOf(top.material, material) }]);
  }
  return (
    <div className="skins" aria-hidden="true">
      {layers.map((layer) => (
        <Skin
          key={layer.id}
          {...layer}
          onCovered={() => setLayers((all) => all.slice(all.indexOf(layer)))}
        >
          {draw(layer.material)}
        </Skin>
      ))}
    </div>
  );
}

type SkinProps = Layer & { onCovered: () => void; children: ReactNode };

function Skin({ material, from, onCovered, children }: SkinProps) {
  const ref = useRef<SVGSVGElement>(null);
  const covered = useEffectEvent(onCovered);

  useLayoutEffect(() => {
    if (!from) return;
    const { x, y, ms } = from;
    const far = Math.ceil(Math.hypot(Math.max(x, PLATE.w - x), Math.max(y, PLATE.h - y)));
    const circle = (r: number) => ({ clipPath: `circle(${r}px at ${x}px ${y}px)` });
    const wave = isCalm()
      ? ref.current!.animate([{ opacity: 0 }, { opacity: 1 }], 120)
      : ref.current!.animate([circle(0), circle(far)], {
          duration: ms,
          easing: 'cubic-bezier(0.3, 0.35, 0.25, 1)',
        });
    wave.onfinish = () => covered();
    return () => wave.cancel();
  }, [from]);

  return (
    <svg
      ref={ref}
      className="skin drawing"
      data-material={material}
      viewBox={`0 0 ${PLATE.w} ${PLATE.h}`}
    >
      {children}
    </svg>
  );
}
