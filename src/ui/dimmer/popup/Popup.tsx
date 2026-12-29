import { useLayoutEffect, useSyncExternalStore } from 'react';
import { groundHex } from '../../look.ts';
import { MODES } from '../../modes.ts';
import { usePopup } from '../../popup.ts';
import type { PopupProps, PopupState } from '../../popup.ts';
import { DialControl } from '../dial/DialControl.tsx';
import { DialDrawing } from '../dial/DialDrawing.tsx';
import { box } from '../draw.ts';
import { useHands, useMachine } from '../hooks.ts';
import { inksOf } from '../inks.ts';
import { RockerDrawing } from '../RockerDrawing.tsx';
import { MARKS, markOf, nameOf } from '../scale.ts';
import { Display, FACES } from './Display.tsx';
import type { Paper } from './Display.tsx';
import { KeyControls, KeysDrawing } from './Keys.tsx';
import type { Key } from './Keys.tsx';
import { DIAL, LEVER, PLATE, ROCKER } from './layout.ts';
import { LeverControl, LeverDrawing } from './Lever.tsx';
import { PlateDrawing } from './Plate.tsx';
import { Skins } from './Skins.tsx';
import type { Material, Source } from './Skins.tsx';
import { Strip } from './Strip.tsx';
import type { StripKey } from './Strip.tsx';
import type { Title } from './Words.tsx';
import '../drawing.css';
import './popup.css';
import './skin.css';

/** The front of one small device. Its material says what happens to the page. */
export function Popup(props: PopupProps) {
  const popup = usePopup(props);
  const { settings, params, page, site, line, lineIn, checks } = popup;
  const { over, down, setOver, hands } = useHands();
  const on = settings.enabled;
  const material: Material = !on ? 'dead' : page.kind === 'closed' ? 'smart' : popup.mode;
  // Where there is nothing to set for a site, the lever looks straight ahead.
  const lever = on && site ? MODES.findIndex(({ value }) => value === site.mode) : 1;
  const mark = markOf(params.A);
  const preset = nameOf(params);
  const machine = useMachine({ mark, lever, face: FACES.indexOf(material) }, on);
  const seen = useSyncExternalStore(machine.watch, machine.mark);
  const hex = seen === mark ? groundHex(params) : MARKS[seen]!.hex;
  const keys = keysOf(popup);
  const title = titleOf(popup);
  const [asks, scope] = [asksOf(popup), scopeOf(site, title.rule)];

  useLayoutEffect(() => {
    document.documentElement.dataset.material = material;
  }, [material]);

  /** The new material comes from the switch or from the lever. */
  const sourceOf = (old: Material, next: Material): Source =>
    old === 'dead' || next === 'dead'
      ? { x: ROCKER.x + (on ? 16 : 46), y: ROCKER.y + 18, ms: 560 }
      : { x: LEVER.x, y: LEVER.y + (lever - 1) * LEVER.throw, ms: 340 };

  return (
    <div
      className="popup"
      data-material={material}
      data-over={over ?? undefined}
      style={{ width: PLATE.w, height: PLATE.h }}
      {...hands}
    >
      <Skins
        material={material}
        sourceOf={sourceOf}
        draw={(skin) => (
          <>
            <PlateDrawing on={on} />
            <LeverDrawing
              machine={machine}
              mode={on && site ? site.mode : null}
              over={over}
              flat={skin === 'dead'}
            />
            <g transform={`translate(${DIAL.x} ${DIAL.y})`}>
              <DialDrawing
                machine={machine}
                mark={skin === 'dead' ? null : seen}
                value={hex}
                preset={preset}
                over={over}
              />
            </g>
            <g transform={`translate(${ROCKER.x} ${ROCKER.y})`}>
              <RockerDrawing on={on} />
            </g>
            <text className="on" x={ROCKER.words} y={ROCKER.y + 23.5}>
              Every site
            </text>
            <KeysDrawing keys={keys} over={over} down={down} />
          </>
        )}
      />
      <Display
        machine={machine}
        title={title}
        lines={{
          dead: lineIn('smart', false),
          smart: lineIn('smart'),
          invert: lineIn('invert'),
          off: lineIn('off'),
          [material]: checks.result ?? line,
        }}
        material={material}
        paper={paperOf(popup)}
        ground={hex}
        {...inksOf(params, hex)}
        raised={asks.length > 0}
      />
      <main inert={!on}>
        {site && (
          <LeverControl
            machine={machine}
            label={`Mode for ${site.owner}`}
            mode={site.mode}
            onChange={site.setMode}
          />
        )}
        <Strip side="left" keys={asks} />
        <Strip side="right" keys={scope} />
        <div className="axis" style={{ left: DIAL.x, top: DIAL.y }}>
          <DialControl
            machine={machine}
            mark={mark}
            value={hex}
            preset={preset}
            onMark={(next) => popup.setGround(MARKS[next]!.A)}
            onPreset={popup.setPreset}
            onOver={setOver}
          />
        </div>
      </main>
      <span className="hit" style={box(ROCKER.x - 6, ROCKER.y - 6, 162, 48)}>
        <input
          type="checkbox"
          role="switch"
          aria-label="okdark on every site"
          checked={on}
          onChange={(event) => popup.setPower(event.currentTarget.checked)}
        />
      </span>
      <KeyControls keys={keys} />
    </div>
  );
}

function titleOf({ page, site }: PopupState): Title {
  const words = page.kind === 'file' ? 'Local file' : 'Not on this page';
  if (!site) return { host: words, owner: words, rule: null };
  const { host, owner, parent } = site;
  const foreign = owner === host ? null : `Rule of ${owner}`;
  return { host, owner, rule: parent ? `Own rule instead of ${parent}` : foreign };
}

/** What the page looks like now, as far as it can be known here. */
function paperOf({ settings, page, mode, status, stuck }: PopupState): Paper {
  if (!settings.enabled) return 'dead';
  if (page.kind === 'closed') return 'smart';
  if (mode === 'off' || status === null || status?.gaveUp) return 'light';
  if (stuck && status) return status.mode === 'off' ? 'light' : status.mode;
  return mode === 'smart' && status?.native ? 'own' : mode;
}

const keysOf = ({ checks, openOptions }: PopupState): Key[] => [
  {
    id: 'check',
    label: checks.checking ? 'Checking' : 'Check this page',
    disabled: !checks.canCheck,
    run: () => void checks.check(),
  },
  { id: 'copy', label: checks.copied ? 'Copied' : 'Copy report', run: () => void checks.copy() },
  { id: 'options', label: 'Options', run: openOptions },
];

/** What there is to decide about the page. */
function asksOf({ line, site, status, reload, openFlag }: PopupState): StripKey[] {
  const asks: StripKey[] = [];
  if (line.action === 'reload') asks.push({ label: 'Reload', run: reload });
  if (line.action === 'flag') asks.push({ label: 'Open flag', run: openFlag });
  // it is dark because of the other extension
  if (status?.rival) return asks;
  if (site?.native === 'left') asks.push({ label: 'Darken anyway', run: site.darken });
  if (site?.native === 'darkened') asks.push({ label: 'Leave as it is', run: site.leave });
  return asks;
}

/** What there is to decide about the rule that the lever sets. */
function scopeOf(site: PopupState['site'], rule: string | null): StripKey[] {
  if (!site || !rule) return [];
  const [label, run] = site.parent ? ['Remove rule', site.join] : ['Only this host', site.setApart];
  return [{ label, title: rule, run }];
}
