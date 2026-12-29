import { type CSSProperties, useLayoutEffect, useRef } from 'react';
import type { Line } from '../../status-text.ts';
import type { Machine } from '../machine.ts';
import { Words } from './Words.tsx';
import type { Title } from './Words.tsx';
import type { Material } from './Skins.tsx';
import { DISPLAY, STRIP } from './layout.ts';

/** The strip in the display has a face for every material, in the order of the lever. */
export const FACES: readonly Material[] = ['dead', 'smart', 'invert', 'off'];

/** What a page looks like. own: it is dark by itself. */
export type Paper = 'dead' | 'smart' | 'invert' | 'light' | 'own';

const PAPERS: Record<Material, Paper> = {
  dead: 'dead',
  smart: 'smart',
  invert: 'invert',
  off: 'light',
};

type Props = {
  machine: Machine;
  title: Title;
  /** The words of every face. */
  lines: Record<Material, Line>;
  material: Material;
  /** What the page looks like now, which is not always what the lever says. */
  paper: Paper;
  /** The ground and the ink that the settings give to a white page. */
  ground: string;
  ink: string;
  quiet: string;
  /** Keys cover the lower edge. */
  raised: boolean;
};

const SIZES = ['l', 'm', 's', 'xs', 'xxs'] as const;

/** The page as it looks now, with its name and its state on it. */
export function Display(props: Props) {
  const { machine, title, lines, material, paper, ground, ink, quiet, raised } = props;
  const drum = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLDivElement>(null);
  const now = FACES.indexOf(material);

  useLayoutEffect(
    () =>
      machine.watch(() => {
        drum.current!.style.transform = `translateY(${-machine.drum.x * DISPLAY.h}px)`;
      }),
    [machine],
  );

  // The largest letters that leave room for everything. Long names break only between their parts.
  const text = `${title.host} ${title.rule} ${lines[material].text}`;
  useLayoutEffect(() => {
    const [head, foot] = [...words.current!.children] as HTMLElement[];
    const room = DISPLAY.h - (raised ? STRIP.h : 0);
    for (const size of SIZES) {
      drum.current!.dataset.size = size;
      const high = head!.offsetHeight + foot!.offsetHeight;
      const host = head!.firstElementChild!;
      if (host.scrollWidth <= host.clientWidth && high <= room) break;
    }
  }, [text, raised]);

  const page = { '--page': ground, '--page-ink': ink, '--page-quiet': quiet } as CSSProperties;
  return (
    <section className="display" style={{ ...page, width: DISPLAY.w, height: DISPLAY.h }}>
      <div ref={drum} className="drum" data-raised={raised || undefined}>
        {FACES.map((face, i) => {
          const look = i === now ? paper : PAPERS[face];
          return (
            <div key={face} className="face" data-paper={look} style={{ height: DISPLAY.h }}>
              {i !== now && <Words title={title} line={lines[face]} ghost />}
            </div>
          );
        })}
        <div
          ref={words}
          className="face words"
          data-paper={paper}
          style={{ height: DISPLAY.h, top: now * DISPLAY.h }}
        >
          <Words title={title} line={lines[material]} />
        </div>
      </div>
    </section>
  );
}
