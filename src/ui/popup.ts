import { useEffect, useState } from 'react';
import type { PresetName } from '../core/color/roles.ts';
import { decide, paramsFor } from '../core/settings/decide.ts';
import type { Mode, SiteRule } from '../core/settings/schema.ts';
import type { Status } from '../engine/messages.ts';
import * as api from './api.ts';
import { useSteady, useStore, useSystemDark } from './hooks.ts';
import { coverOf, pageOf } from './hosts.ts';
import type { Page } from './hosts.ts';
import { darkPaper, isDark, ownPaper } from './inks.ts';
import { withParam, withPreset } from './look.ts';
import { defaultMode } from './modes.ts';
import { reportText } from './report.ts';
import { auditLine, statusLine } from './status-text.ts';
import type { Line } from './status-text.ts';
import type { Store } from './store.ts';

/** undefined: no answer yet. null: nothing in the tab answers. */
export type Answer = Status | null | undefined;
export type PopupProps = {
  store: Store;
  tab: api.Tab | null;
  status: Answer;
  /** The ground of the page as it was when the popup opened. */
  ground: string | null;
};
export type PopupState = ReturnType<typeof usePopup>;

const FLAG_PAGE = 'chrome://flags/#enable-force-dark';

/** A page that was dark needs a moment until it has its own colours back, and some fade to them. */
const TURNING = [200, 600];

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Everything the popup knows and does. How it looks is not decided here. */
export function usePopup(props: PopupProps) {
  const { store, tab: firstTab, status: firstStatus, ground: firstGround } = props;
  const settings = useStore(store);
  const systemDark = useSystemDark();
  const [tab, setTab] = useState(firstTab);
  const [status, setStatus] = useState<Answer>(firstStatus);
  const page = pageOf(tab?.url);
  const host = page.kind === 'site' ? page.host : '';
  const { mode } = decide(settings, {}, host, systemDark);
  const { owner, rule, parent } = coverOf(settings.sites, host);
  const isKnownDark = Boolean(
    status?.native || status?.verdict === 'dark' || rule?.forceSmart || rule?.leaveNative,
  );
  /** It is dark by itself, and that is enough. */
  const isLeft =
    isKnownDark && decide(settings, { [host]: { v: 'dark', at: 0 } }, host, systemDark).native;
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

  const lineFor = (status: Answer) =>
    statusLine({ page, settings, mode, systemDark, status, isLeft, stuck: stuckIn === mode });
  const now = lineFor(status);
  const steady = useSteady(now);
  // Most changes have arrived before a line about the wait could be read.
  const isBrief = now.tone === 'busy' && steady.tone !== 'busy';

  /** The page shows its own colours, as far as it can be known here. */
  const bare = mode === 'off' || status === null || Boolean(status?.gaveUp) || isLeft;
  const [ownGround, setOwnGround] = useState(bare ? firstGround : null);
  useEffect(() => {
    if (tabId === undefined || !bare) return;
    let live = true;
    void (async () => {
      for (const pause of TURNING) {
        await sleep(pause);
        const ground = live ? await api.readGround(tabId) : null;
        if (live) setOwnGround(ground);
      }
    })();
    return () => {
      live = false;
    };
  }, [tabId, bare, tab?.url]);

  // The engine may be started by this change, so "nothing answers" is open again.
  function expectAnswer() {
    setStatus((answer) => answer ?? undefined);
    setStuckIn(null);
  }

  /** The rule that decides on this site, and what can be done with it. */
  function siteOf(host: string) {
    const mode = rule?.mode ?? defaultMode(settings.listMode);
    const { leaveNative: _leave, forceSmart: _force, ...plain } = { ...rule, mode };
    const put = (host: string, rule: SiteRule | null) => {
      expectAnswer();
      store.setSite(host, rule);
    };
    return {
      host,
      owner,
      mode,
      parent: parent?.host ?? null,
      setMode: (next: Mode) => put(owner, { ...rule, mode: next }),
      /** `anyway`: also where it is dark by itself. */
      darken: (anyway: boolean) =>
        put(owner, { ...plain, mode: 'smart', ...(anyway && { forceSmart: true }) }),
      leave: () => put(owner, { ...plain, mode: 'smart', leaveNative: true }),
      setApart: () => put(host, { ...rule, mode }),
      join: () => put(host, null),
    };
  }

  function setPower(enabled: boolean) {
    expectAnswer();
    store.update((s) => ({ ...s, enabled }));
  }

  const params = paramsFor(settings);
  const own = ownPaper(ownGround, isKnownDark);
  const isOwnDark = isDark(own);
  const site = page.kind === 'site' ? siteOf(page.host) : null;
  const line = isBrief ? lineFor(status && { ...status, mode }) : steady;
  return {
    settings,
    params,
    page,
    /** What the page looks like now: the popup is printed on it. */
    paper: bare && page.kind !== 'closed' ? own : darkPaper(params),
    /** Without okdark this page is dark too. */
    isOwnDark,
    isLeft,
    /** False where the system or Dark Reader decides first, and where no extension runs. */
    canChoose: Boolean(site) && line.action !== 'anytime' && !(isLeft && status?.rival),
    /** okdark makes this page dark, or would if it could. */
    isDark: mode !== 'off' && !isLeft,
    /** Dark by okdark, or as the page is without it. */
    setDark(dark: boolean) {
      if (!site) return;
      if (dark && !settings.enabled) setPower(true);
      // an inverted site is dark as soon as okdark is on
      if (dark && site.mode !== 'invert') site.darken(isOwnDark);
      if (!dark && isOwnDark) site.leave();
      if (!dark && !isOwnDark) site.setMode('off');
    },
    status,
    /** What the settings and the system ask for. The rule of the site can say something else. */
    mode,
    line,
    site,
    checks: useChecks(tab, page, mode, status),
    setPower,
    /** No longer only while the system is dark. */
    setAnytime() {
      expectAnswer();
      store.update((s) => ({ ...s, onlyWhenSystemDark: false }));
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
