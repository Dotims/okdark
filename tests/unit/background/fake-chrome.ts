import { vi } from 'vitest';

type Fields = Record<string, unknown>;
type Script = { id: string; matches?: string[]; excludeMatches?: string[] } & Fields;

const event = () => {
  const listeners: ((...args: never[]) => void)[] = [];
  return {
    addListener: (listener: (...args: never[]) => void) => void listeners.push(listener),
    fire: (...args: unknown[]) => listeners.forEach((listener) => listener(...(args as never[]))),
  };
};

/** One storage area. Like Chrome, it says nothing when a value stays the same. */
function area() {
  const data: Fields = {};
  const onChanged = event();
  return {
    data,
    onChanged,
    get: async (key: string | null): Promise<Fields> => {
      if (key === null) return structuredClone(data);
      return key in data ? { [key]: structuredClone(data[key]) } : {};
    },
    remove: async (keys: string[]) => keys.forEach((key) => delete data[key]),
    set: async (values: Fields) => {
      for (const [key, newValue] of Object.entries(structuredClone(values))) {
        const oldValue = data[key];
        if (JSON.stringify(oldValue) === JSON.stringify(newValue)) continue;
        data[key] = newValue;
        onChanged.fire({ [key]: { oldValue, newValue } });
      }
    },
  };
}

/** The rules of chrome.scripting that matter: it throws where Chrome throws. */
function scripting() {
  const scripts = new Map<string, Script>();
  const check = ({ matches, excludeMatches = [] }: Script) => {
    if (!matches?.length) throw new Error('must specify at least one match');
    if ([...matches, ...excludeMatches].some((pattern) => pattern.includes('bad'))) {
      throw new Error('Invalid host');
    }
  };
  return {
    scripts,
    getRegisteredContentScripts: vi.fn(async () => structuredClone([...scripts.values()])),
    registerContentScripts: vi.fn(async (added: Script[]) => {
      added.forEach(check);
      const twice = added.find(({ id }) => scripts.has(id));
      if (twice) throw new Error(`Duplicate script ID '${twice.id}'`);
      for (const script of added) scripts.set(script.id, structuredClone(script));
    }),
    updateContentScripts: vi.fn(async (changed: Script[]) => {
      changed.forEach(check);
      const gone = changed.find(({ id }) => !scripts.has(id));
      if (gone) throw new Error(`Nonexistent script ID '${gone.id}'`);
      for (const script of changed) scripts.set(script.id, structuredClone(script));
    }),
    unregisterContentScripts: vi.fn(async () => scripts.clear()),
    executeScript: vi.fn(async (_how: Fields) => []),
  };
}

export const fakeChrome = () => ({
  storage: { local: area(), session: area() },
  scripting: scripting(),
  tabs: { query: vi.fn(async (_filter: Fields): Promise<Fields[]> => []) },
});
