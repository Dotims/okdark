import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { decide, paramsFor } from '../../src/core/settings/decide.ts';
import type { Mode, Settings, SiteRule } from '../../src/core/settings/schema.ts';
import type { Status } from '../../src/engine/messages.ts';
import { Mark } from '../../src/ui/dimmer/Mark.tsx';
import * as api from '../../src/ui/api.ts';
import { Button } from '../../src/ui/Button.tsx';
import { Darkness } from '../../src/ui/Darkness.tsx';
import { Fold } from '../../src/ui/Fold.tsx';
import { useGround, useSteady, useStore, useSystemDark } from '../../src/ui/hooks.ts';
import { HostLine } from '../../src/ui/HostLine.tsx';
import { coverOf, pageOf, shortHost } from '../../src/ui/hosts.ts';
import type { Page } from '../../src/ui/hosts.ts';
import { Icon } from '../../src/ui/Icon.tsx';
import type { IconName } from '../../src/ui/Icon.tsx';
import { withPreset } from '../../src/ui/look.ts';
import { MODES, defaultMode } from '../../src/ui/modes.ts';
import { Presets } from '../../src/ui/Presets.tsx';
import { reportText } from '../../src/ui/report.ts';
import { Segmented } from '../../src/ui/Segmented.tsx';
import { auditLine, statusLine } from '../../src/ui/status-text.ts';
import type { Line, Tone } from '../../src/ui/status-text.ts';
import type { Store } from '../../src/ui/store.ts';
import { Swap } from '../../src/ui/Swap.tsx';
import { Switch } from '../../src/ui/Switch.tsx';

/** undefined: no answer yet. null: nothing in the tab answers. */
type Answer = Status | null | undefined;
type Props = { store: Store; tab: api.Tab | null; status: Answer };

const FLAG_PAGE = 'chrome://flags/#enable-force-dark';

const NATIVE = [
  { value: 'leave', label: 'Leave as it is' },
  { value: 'darken', label: 'Darken anyway' },
] as const;

const TONE_ICON: Record<Tone, IconName> = {
  ok: 'check',
  idle: 'dash',
  busy: 'busy',
  alert: 'alert',
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function App({ store, tab: firstTab, status: firstStatus }: Props) {
  const settings = useStore(store);
  const systemDark = useSystemDark();
  const [tab, setTab] = useState(firstTab);
  const [status, setStatus] = useState<Answer>(firstStatus);
  const page = pageOf(tab?.url);
  const host = page.kind === 'site' ? page.host : '';
  const { mode } = decide(settings, {}, host, systemDark);
  const tabId = tab?.id;
  useGround(paramsFor(settings).A);

  useEffect(() => {
    if (tabId === undefined) return;
    const stopTab = api.watchTab(tabId, (next, loading) => {
      setTab(next);
      if (loading) setStatus(undefined);
      else void api.readStatus(tabId).then(setStatus);
    });
    const stopStatus = api.watchStatus(tabId, setStatus);
    return () => {
      stopTab();
      stopStatus();
    };
  }, [tabId]);

  // A change reaches the page through the storage: ask until the engine has followed, or give up.
  const behind = page.kind !== 'closed' && mode !== 'off' && status?.mode !== mode;
  const waiting = behind && status !== null;
  const [stuckIn, setStuckIn] = useState<Mode | null>(null);
  useEffect(() => {
    if (tabId === undefined || !waiting) return;
    let live = true;
    void (async () => {
      let answer: Status | null = null;
      for (const pause of [60, 140, 300, 700]) {
        await sleep(pause);
        answer = await api.readStatus(tabId);
        if (!live) return;
        if (answer?.mode === mode) break;
      }
      setStatus(answer);
      setStuckIn(answer?.mode === mode ? null : mode);
    })();
    return () => {
      live = false;
    };
  }, [tabId, mode, waiting]);

  const stuck = stuckIn === mode;
  const line = useSteady(statusLine({ page, settings, mode, systemDark, status, stuck }));

  // The engine may be started by this change, so "nothing answers" is open again.
  function expectAnswer() {
    setStatus((answer) => answer ?? undefined);
    setStuckIn(null);
  }

  return (
    <div className="popup">
      <header>
        <Mark on={settings.enabled} size={24} />
        <span>okdark</span>
        <Switch
          label="okdark on every site"
          checked={settings.enabled}
          onChange={(enabled) => {
            expectAnswer();
            store.update((s) => ({ ...s, enabled }));
          }}
        />
      </header>
      <main inert={!settings.enabled}>
        <Site
          page={page}
          settings={settings}
          status={status}
          onRule={(owner, rule) => {
            expectAnswer();
            store.setSite(owner, rule);
          }}
        />
        <section className="look">
          <h2>All sites</h2>
          <Presets
            settings={settings}
            onPick={(preset) => store.update((s) => withPreset(s, preset))}
          />
          <Darkness store={store} settings={settings} />
        </section>
      </main>
      <Foot tab={tab} page={page} mode={mode} status={status} line={line} />
    </div>
  );
}

type SiteProps = {
  page: Page;
  settings: Settings;
  status: Answer;
  onRule: (host: string, rule: SiteRule | null) => void;
};

function Site({ page, settings, status, onRule }: SiteProps) {
  if (page.kind !== 'site') {
    return (
      <section className="site">
        <h1>{page.kind === 'file' ? 'Local file' : 'Not on this page'}</h1>
      </section>
    );
  }
  const { host } = page;
  const { owner, rule, parent } = coverOf(settings.sites, host);
  const mode = rule?.mode ?? defaultMode(settings.listMode);
  const put = (change: Partial<SiteRule>) => onRule(owner, { ...rule, mode, ...change });
  const { leaveNative: _leave, forceSmart: _force, ...plain } = { mode, ...rule };
  // What the settings do with this site if it is dark by itself.
  const left = decide(settings, { [host]: { v: 'dark', at: 0 } }, host, true).native;
  const dark =
    mode === 'smart' &&
    (status?.native || status?.verdict === 'dark' || rule?.forceSmart || rule?.leaveNative);

  return (
    <section className="site">
      <Host host={host} owner={owner} />
      <Segmented
        label={`Mode for ${owner}`}
        options={MODES}
        value={mode}
        onChange={(next: Mode) => put({ mode: next })}
      />
      <Fold open={Boolean(dark)}>
        <div className="row">
          <Segmented
            label="This site is dark by itself"
            options={NATIVE}
            value={left ? 'leave' : 'darken'}
            onChange={(next) =>
              onRule(owner, {
                ...plain,
                ...(next === 'darken' ? { forceSmart: true } : { leaveNative: true }),
              })
            }
          />
        </div>
      </Fold>
      <Fold open={owner !== host || parent !== null}>
        <div className="row scope">
          {parent ? (
            <>
              Own rule instead of <HostLine host={parent.host} />
              <Button onClick={() => onRule(host, null)}>Remove</Button>
            </>
          ) : (
            <>
              Rule of <HostLine host={owner} />
              <Button onClick={() => onRule(host, { ...rule, mode })}>Only this host</Button>
            </>
          )}
        </div>
      </Fold>
    </section>
  );
}

/** The part of the name that the rule belongs to is bright, the rest of it is not. */
function Host({ host, owner }: { host: string; owner: string }) {
  const parts = shortHost(host, 72).split(/(?<=\.)/);
  const own = owner === host ? parts.length : owner.split('.').length;
  return (
    <h1 title={host} data-long={host.length > 25 || undefined}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          <span data-sub={i < parts.length - own || undefined}>{part}</span>
          <wbr />
        </Fragment>
      ))}
    </h1>
  );
}

type FootProps = {
  tab: api.Tab | null;
  page: Page;
  mode: Mode;
  status: Answer;
  line: Line;
};

function Foot({ tab, page, mode, status, line }: FootProps) {
  const [checking, setChecking] = useState(false);
  const [audit, setAudit] = useState<{ of: string; line: Line } | null>(null);
  const [copied, setCopied] = useState(false);
  // an inverted page has its own computed colours: there is nothing to compare
  const canCheck = Boolean(status) && mode === 'smart';
  // The numbers hold for the page and the mode they were counted in.
  const of = `${mode} ${tab?.url}`;
  const result = !checking && audit?.of === of ? audit : null;

  async function check() {
    if (!tab) return;
    setChecking(true);
    setAudit({ of, line: auditLine(await api.runAudit(tab.id)) });
    setChecking(false);
  }

  async function copy() {
    const versions = await api.readVersions();
    await api.copyText(reportText({ versions, page, mode, status: status ?? null }));
    setCopied(true);
    await sleep(1600);
    setCopied(false);
  }

  const act = {
    reload: { label: 'Reload', run: () => tab && api.reloadTab(tab.id) },
    flag: { label: 'Open flag', run: () => api.openTab(FLAG_PAGE) },
  };
  const action = line.action && act[line.action];

  return (
    <footer>
      <div role="status">
        <StatusRow line={line}>
          {action && (
            <Button tone="solid" onClick={action.run}>
              {action.label}
            </Button>
          )}
        </StatusRow>
        <Fold open={result !== null}>{result && <StatusRow line={result.line} />}</Fold>
      </div>
      <nav>
        <Button disabled={!canCheck} onClick={check}>
          <Swap labels={['Check this page', 'Checking']} at={checking ? 1 : 0} />
        </Button>
        <Button onClick={copy}>
          <Swap labels={['Copy report', 'Copied']} at={copied ? 1 : 0} />
        </Button>
        <Button onClick={() => api.openOptions()}>Options</Button>
      </nav>
    </footer>
  );
}

/** Numbers stand out, and a line that is too long breaks between its clauses. */
function StatusRow({ line, children }: { line: Line; children?: ReactNode }) {
  const clauses = line.text.split(/(?<=,) /);
  return (
    <p className="status" data-tone={line.tone}>
      <Icon name={TONE_ICON[line.tone]} />
      <span>
        {clauses.map((clause, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span>
              {clause
                .split(/(\d[\d,]*\d|\d)/)
                .map((part, j) => (j % 2 ? <b key={j}>{part}</b> : part))}
            </span>
          </Fragment>
        ))}
      </span>
      {children}
    </p>
  );
}
