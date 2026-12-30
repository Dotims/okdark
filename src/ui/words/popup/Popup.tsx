import { Fragment } from 'react';
import { partsOf, shortHost } from '../../hosts.ts';
import { reachOf } from '../../modes.ts';
import { usePopup } from '../../popup.ts';
import type { PopupProps, PopupState } from '../../popup.ts';
import { MARKS, markOf } from '../../scale.ts';
import { Band } from '../Band.tsx';
import { Switch } from '../Choice.tsx';
import { sweep, usePaper } from '../paper.ts';
import type { Sign } from '../pen.ts';
import { Words } from '../Words.tsx';
import './popup.css';

/** Two words, and the pen says which of them is so. */
export function Popup(props: PopupProps) {
  const popup = usePopup(props);
  const { settings, params, paper, site } = popup;
  usePaper(paper);

  return (
    <div className="popup">
      <header>
        <Title popup={popup} />
        <button type="button" onClick={popup.openOptions}>
          options
        </button>
      </header>
      <main>
        <Words
          label={site?.owner ?? 'This page'}
          dark={popup.isDark}
          sign={signOf(popup)}
          mark={markOf(params.A)}
          own={popup.isOwnDark}
          disabled={!popup.canChoose}
          onDark={popup.setDark}
        />
        <Notes popup={popup} />
        <Help popup={popup} />
      </main>
      <footer>
        <p>
          {reachOf(settings.listMode)}
          <Switch
            label={`okdark on ${reachOf(settings.listMode)}`}
            name="power"
            on={settings.enabled}
            onPick={(on) => sweep(on ? 'down' : 'up', () => popup.setPower(on))}
          />
        </p>
        <Band
          settings={settings}
          onMark={(next) => popup.setGround(MARKS[next]!.A)}
          onPreset={popup.setPreset}
        />
      </footer>
    </div>
  );
}

function signOf({ page, line }: PopupState): Sign | 'void' | null {
  if (page.kind === 'closed') return 'void';
  if (line.tone === 'busy') return null;
  return line.tone === 'alert' ? 'doubt' : 'ok';
}

const LONGEST = 60;

/** The site. What the choice does not depend on is weaker: the rule can be one for a whole domain. */
function Title({ popup: { page, site } }: { popup: PopupState }) {
  if (!site) return <h1>{page.kind === 'file' ? 'local file' : 'not here'}</h1>;
  const parts = partsOf(shortHost(site.host, LONGEST));
  const own = partsOf(site.owner).length;
  return (
    <h1 title={site.host}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <span data-sub={i < parts.length - own || undefined}>{part}</span>
          <wbr />
        </Fragment>
      ))}
    </h1>
  );
}

/** What cannot be seen on the page itself, each with what can be done about it. */
function Notes({ popup }: { popup: PopupState }) {
  const { line, site } = popup;
  const actions = {
    reload: { act: 'reload the page', run: popup.reload },
    flag: { act: 'open the flag', run: popup.openFlag },
    anytime: { act: 'dark anyway', run: popup.setAnytime },
  };
  const action = line.action && actions[line.action];
  return (
    <div className="notes">
      <p>
        <span role="status" className={line.plain && 'hidden'}>
          {line.text}
        </span>
        {action && <Act {...action} />}
      </p>
      {site && site.owner !== site.host && (
        <p>
          <span>Set for all of {site.owner}</span>
          <Act act="only here" run={site.setApart} />
        </p>
      )}
      {site?.parent && (
        <p>
          <span>Set for this host only</span>
          <Act act={`like ${site.parent}`} run={site.join} />
        </p>
      )}
    </div>
  );
}

const Act = ({ act, run }: { act: string; run: () => void }) => (
  <button type="button" onClick={run}>
    {act}
  </button>
);

/** What to do when the page came out wrong. */
function Help({ popup: { mode, isLeft, site, status, checks } }: { popup: PopupState }) {
  const isInverted = mode === 'invert';
  return (
    <div className="help" data-away={mode === 'off' || isLeft || !status || undefined}>
      <p>looks wrong?</p>
      {site && (
        <button
          type="button"
          className="marked"
          title="Turn the whole page over, instead of changing each colour"
          aria-pressed={isInverted}
          onClick={() => site.setMode(isInverted ? 'smart' : 'invert')}
        >
          invert
        </button>
      )}
      <button
        type="button"
        title="Count the texts in view that are hard to read"
        disabled={!checks.canCheck}
        onClick={() => void checks.check()}
      >
        {checks.checking ? 'checking' : 'check'}
      </button>
      <button
        type="button"
        title="What okdark knows about this page, without its address and its content"
        onClick={() => void checks.copy()}
      >
        {checks.copied ? 'copied' : 'copy report'}
      </button>
      <p aria-live="polite">{checks.result?.text}</p>
    </div>
  );
}
