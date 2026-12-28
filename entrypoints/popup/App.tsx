import { Fragment, type ReactNode, useEffect, useState } from 'react';
import { decide, paramsFor } from '../../src/core/settings/decide.ts';
import type { Mode, Settings, SiteRule } from '../../src/core/settings/schema.ts';
import type { AuditReply, Status } from '../../src/engine/messages.ts';
import * as api from '../../src/ui/api.ts';
import { Darkness } from '../../src/ui/Darkness.tsx';
import { Fold } from '../../src/ui/Fold.tsx';
import { useGround, useStore, useSystemDark } from '../../src/ui/hooks.ts';
import { coverOf, pageOf, shortHost } from '../../src/ui/hosts.ts';
import type { Page } from '../../src/ui/hosts.ts';
import { Icon } from '../../src/ui/Icon.tsx';
import type { IconName } from '../../src/ui/Icon.tsx';
import { withPreset } from '../../src/ui/look.ts';
import { Mark } from '../../src/ui/Mark.tsx';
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
    })();
    return () => {
      live = false;
    };
  }, [tabId, mode, waiting]);

  // The engine may be started by this change, so "nothing answers" is open again.
  const expectAnswer = () => setStatus((answer) => answer ?? undefined);

  return (
    <div className="popup">
      <header>
        <Mark />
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
      <Foot
        tabId={tabId}
        page={page}
        mode={mode}
        status={status}
        line={statusLine({ page, settings, mode, systemDark, status })}
      />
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
              <span title={parent.host}>Own rule, not that of {parent.host}</span>
              <button className="btn" onClick={() => onRule(host, null)}>
                Drop it
              </button>
            </>
          ) : (
            <>
              <span title={owner}>Rule of {owner}</span>
              <button className="btn" onClick={() => onRule(host, { ...rule, mode })}>
                Only this host
              </button>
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
  tabId: number | undefined;
  page: Page;
  mode: Mode;
  status: Answer;
  line: Line;
};

function Foot({ tabId, page, mode, status, line }: FootProps) {
  const [audit, setAudit] = useState<{ line: Line } | 'busy' | null>(null);
  const [copied, setCopied] = useState(false);
  const running = tabId !== undefined && Boolean(status) && mode !== 'off';

  async function check() {
    if (tabId === undefined) return;
    setAudit('busy');
    setAudit({ line: auditLine((await api.runAudit(tabId)) as AuditReply | null) });
  }

  async function copy() {
    const versions = await api.readVersions();
    await api.copyText(reportText({ versions, page, mode, status: status ?? null }));
    setCopied(true);
    await sleep(1600);
    setCopied(false);
  }

  const act = {
    reload: { label: 'Reload', run: () => tabId !== undefined && api.reloadTab(tabId) },
    flag: { label: 'Open flag', run: () => api.openTab(FLAG_PAGE) },
  };
  const action = line.action && act[line.action];
  const result = audit === 'busy' ? null : audit;

  return (
    <footer>
      <div role="status">
        <StatusRow line={line}>
          {action && (
            <button className="btn solid" onClick={action.run}>
              {action.label}
            </button>
          )}
        </StatusRow>
        <Fold open={result !== null}>{result && <StatusRow line={result.line} />}</Fold>
      </div>
      <nav>
        <button className="btn" disabled={!running} onClick={check}>
          <Swap labels={['Check this page', 'Checking']} at={audit === 'busy' ? 1 : 0} />
        </button>
        <button className="btn" onClick={copy}>
          <Swap labels={['Copy report', 'Copied']} at={copied ? 1 : 0} />
        </button>
        <button className="btn" onClick={() => api.openOptions()}>
          Options
        </button>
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
