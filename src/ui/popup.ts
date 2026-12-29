import { useEffect, useState } from 'react';
import type { PresetName } from '../core/color/roles.ts';
import { decide, paramsFor } from '../core/settings/decide.ts';
import type { Mode, SiteRule } from '../core/settings/schema.ts';
import type { Status } from '../engine/messages.ts';
import * as api from './api.ts';
import { useSteady, useStore, useSystemDark } from './hooks.ts';
import { coverOf, pageOf } from './hosts.ts';
import type { Page } from './hosts.ts';
import { withParam, withPreset } from './look.ts';
import { defaultMode } from './modes.ts';
import { reportText } from './report.ts';
import { auditLine, statusLine } from './status-text.ts';
import type { Line } from './status-text.ts';
import type { Store } from './store.ts';

/** undefined: no answer yet. null: nothing in the tab answers. */
export type Answer = Status | null | undefined;
export type PopupProps = { store: Store; tab: api.Tab | null; status: Answer };
export type PopupState = ReturnType<typeof usePopup>;

const FLAG_PAGE = 'chrome://flags/#enable-force-dark';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything the popup knows and does. How it looks is not decided here. */
export function usePopup({ store, tab: firstTab, status: firstStatus }: PopupProps) {
  const settings = useStore(store);
  const systemDark = useSystemDark();
  const [tab, setTab] = useState(firstTab);
  const [status, setStatus] = useState<Answer>(firstStatus);
  const page = pageOf(tab?.url);
  const host = page.kind === 'site' ? page.host : '';
  const { mode } = decide(settings, {}, host, systemDark);
  const tabId = tab?.id;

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
  const now = statusLine({ page, settings, mode, systemDark, status, stuck });
  const steady = useSteady(now);

  /** What the line says in another mode, if the page follows. */
  const lineIn = (next: Mode, enabled = true) =>
    statusLine({
      page,
      settings: { ...settings, enabled },
      mode: next,
      systemDark: true,
      status: status && { ...status, mode: next },
    });

  // The engine may be started by this change, so "nothing answers" is open again.
  function expectAnswer() {
    setStatus((answer) => answer ?? undefined);
    setStuckIn(null);
  }

  /** The rule that decides on this site, and what can be done with it. */
  function siteOf(host: string) {
    const { owner, rule, parent } = coverOf(settings.sites, host);
    const mode = rule?.mode ?? defaultMode(settings.listMode);
    const { leaveNative: _leave, forceSmart: _force, ...plain } = { mode, ...rule };
    const put = (host: string, rule: SiteRule | null) => {
      expectAnswer();
      store.setSite(host, rule);
    };
    const isDark =
      mode === 'smart' &&
      (status?.native || status?.verdict === 'dark' || rule?.forceSmart || rule?.leaveNative);
    // What the settings do with this site if it is dark by itself.
    const left = decide(settings, { [host]: { v: 'dark', at: 0 } }, host, true).native;
    return {
      host,
      owner,
      mode,
      parent: parent?.host ?? null,
      /** null when the page is not dark by itself. */
      native: isDark ? (left ? ('left' as const) : ('darkened' as const)) : null,
      setMode: (next: Mode) => put(owner, { ...rule, mode: next }),
      darken: () => put(owner, { ...plain, forceSmart: true }),
      leave: () => put(owner, { ...plain, leaveNative: true }),
      setApart: () => put(host, { ...rule, mode }),
      join: () => put(host, null),
    };
  }

  return {
    settings,
    params: paramsFor(settings),
    page,
    status,
    /** What the settings and the system ask for. The rule of the site can say something else. */
    mode,
    stuck,
    // Most changes have arrived before a line about the wait could be read.
    line: now.tone === 'busy' && steady.tone !== 'busy' ? lineIn(mode) : steady,
    lineIn,
    site: page.kind === 'site' ? siteOf(page.host) : null,
    checks: useChecks(tab, page, mode, status),
    setPower(enabled: boolean) {
      expectAnswer();
      store.update((s) => ({ ...s, enabled }));
    },
    setPreset: (preset: PresetName) => store.update((s) => withPreset(s, preset)),
    setGround: (A: number) => store.update((s) => withParam(s, 'A', A), 'param:A'),
    reload: () => tab && void api.reloadTab(tab.id),
    openFlag: () => void api.openTab(FLAG_PAGE),
    openOptions: () => void api.openOptions(),
  };
}

/** "Check this page" and "Copy report". */
function useChecks(tab: api.Tab | null, page: Page, mode: Mode, status: Answer) {
  const [checking, setChecking] = useState(false);
  const [audit, setAudit] = useState<{ of: string; line: Line } | null>(null);
  const [copied, setCopied] = useState(false);
  // The numbers hold for the page and the mode they were counted in.
  const of = `${mode} ${tab?.url}`;
  return {
    // an inverted page has its own computed colours: there is nothing to compare
    canCheck: Boolean(status) && mode === 'smart',
    checking,
    result: !checking && audit?.of === of ? audit.line : null,
    copied,
    async check() {
      if (!tab) return;
      setChecking(true);
      setAudit({ of, line: auditLine(await api.runAudit(tab.id)) });
      setChecking(false);
    },
    async copy() {
      const versions = await api.readVersions();
      await api.copyText(reportText({ versions, page, mode, status: status ?? null }));
      setCopied(true);
      await sleep(1600);
      setCopied(false);
    },
  };
}
