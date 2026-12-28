import type { Settings, SiteRule } from '../core/settings/schema.ts';
import { withRule } from '../core/settings/site-match.ts';

/** The part of api.ts the store needs. */
export type SettingsPort = {
  readSettings(): Promise<Settings>;
  writeSettings(settings: Settings): Promise<void>;
  setSite(host: string, rule: SiteRule | null): Promise<void>;
  watchSettings(listener: (settings: Settings) => void): () => void;
};

type Apply = (settings: Settings) => Settings;
type Job = { apply: Apply; send: () => Promise<void>; key: string | undefined };

export type Store = {
  /** The stored settings with every change on top that is still on its way. */
  get(): Settings;
  subscribe(listener: () => void): () => void;
  /** Waiting changes with the same key replace each other, so a drag writes at most once per gap. */
  update(apply: Apply, key?: string): void;
  setSite(host: string, rule: SiteRule | null): void;
  /** Resolves when nothing is on its way. */
  settled(): Promise<void>;
};

const GAP = 100;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function createStore(port: SettingsPort, first: Settings): Store {
  let stored = first;
  let shown = first;
  let sending: Job | null = null;
  let waiting: Job[] = [];
  let running: Promise<void> | null = null;
  const listeners = new Set<() => void>();

  function emit() {
    shown = [...(sending ? [sending] : []), ...waiting].reduce((s, job) => job.apply(s), stored);
    for (const listener of listeners) listener();
  }

  port.watchSettings((settings) => {
    stored = settings;
    emit();
  });

  async function run() {
    for (let job = waiting.shift(); job; job = waiting.shift()) {
      sending = job;
      try {
        await job.send();
        stored = await port.readSettings();
      } catch (error) {
        console.error('okdark: a setting was not saved', error);
      }
      sending = null;
      emit();
      if (job.key !== undefined) await sleep(GAP);
    }
    running = null;
  }

  function add(job: Job) {
    const at = job.key === undefined ? -1 : waiting.findIndex((other) => other.key === job.key);
    waiting = at < 0 ? [...waiting, job] : waiting.with(at, job);
    emit();
    running ??= run();
  }

  return {
    get: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    update(apply, key) {
      const send = async () => port.writeSettings(apply(await port.readSettings()));
      add({ apply, send, key });
    },
    setSite(host, rule) {
      const apply: Apply = (settings) => withRule(settings, host, rule);
      add({ apply, send: () => port.setSite(host, rule), key: undefined });
    },
    settled: () => running ?? Promise.resolve(),
  };
}
