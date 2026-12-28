import type { CacheEntry, CacheRecord, StoredEntry } from '../engine/messages.ts';

/** In characters. */
export type Limits = { origin: number; total: number };

export type CacheOptions = Limits & { build: string; browser: number; name?: string };

/** One row per origin: everything about its sheets except their texts, which are rows of their own. */
type Row = {
  origin: string;
  build: string;
  browser: number;
  at: number;
  size: number;
  sheets: Map<string, { at: number; size: number }>;
};

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const finished = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });

/** Every sheet of one origin: an array sorts after every string. */
const sheetsOf = (origin: string) => IDBKeyRange.bound([origin], [origin, []]);

/** What an entry counts. The key is part of it, so an entry is never free. */
const sizeOf = (key: string, entry: CacheEntry) => key.length + entry.fp.length + entry.tpl.length;

/** The template cache (docs/RUNTIME.md section 12). The caller vouches for the origin. */
export function openCache({ build, browser, origin: perOrigin, total: max, name }: CacheOptions) {
  let opened: Promise<IDBDatabase> | undefined;
  const isCurrent = (row: Row) => row.build === build && row.browser === browser;

  function open(): Promise<IDBDatabase> {
    if (opened) return opened;
    const request = indexedDB.open(name ?? 'cache', 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore('origins', { keyPath: 'origin' }).createIndex('at', 'at');
      db.createObjectStore('sheets');
      db.createObjectStore('total');
    };
    opened = done(request);
    opened.then(
      (db) => (db.onclose = () => (opened = undefined)),
      () => (opened = undefined),
    );
    return opened;
  }

  async function begin(mode: IDBTransactionMode) {
    const db = await open();
    const transaction = db.transaction(['origins', 'sheets', 'total'], mode, {
      durability: 'relaxed',
    });
    const store = (name: string) => transaction.objectStore(name);
    return {
      transaction,
      origins: store('origins'),
      sheets: store('sheets'),
      total: store('total'),
    };
  }

  return {
    async get(origin: string): Promise<CacheRecord | null> {
      const { origins, sheets } = await begin('readonly');
      const row = await done<Row | undefined>(origins.get(origin));
      if (!row || !isCurrent(row)) return null;
      const [keys, entries] = await Promise.all([
        done(sheets.getAllKeys(sheetsOf(origin))) as Promise<unknown> as Promise<
          [string, string][]
        >,
        done<CacheEntry[]>(sheets.getAll(sheetsOf(origin))),
      ]);
      const stored = keys.map(([, key], i): [string, StoredEntry] => [
        key,
        { ...entries[i]!, at: row.sheets.get(key)?.at ?? 0 },
      ]);
      return { v: 1, build, browser, at: row.at, sheets: Object.fromEntries(stored) };
    },

    /** Merges new entries, marks the used ones, then drops what is over the limits: oldest first. */
    async put(
      origin: string,
      entries: Iterable<readonly [string, CacheEntry]>,
      used: Iterable<string>,
      now = Date.now(),
    ): Promise<void> {
      const { transaction, origins, sheets, total } = await begin('readwrite');
      const old = await done<Row | undefined>(origins.get(origin));
      let size = ((await done(total.get('size'))) ?? 0) - (old?.size ?? 0);
      if (old && !isCurrent(old)) sheets.delete(sheetsOf(origin));
      const row: Row =
        old && isCurrent(old) ? old : { origin, build, browser, at: 0, size: 0, sheets: new Map() };

      const drop = (key: string) => {
        const sheet = row.sheets.get(key);
        if (!sheet) return;
        row.size -= sheet.size;
        row.sheets.delete(key);
        sheets.delete([origin, key]);
      };
      for (const [key, entry] of entries) {
        drop(key);
        const size = sizeOf(key, entry);
        if (size > perOrigin) continue;
        row.size += size;
        row.sheets.set(key, { at: now, size });
        sheets.put(entry, [origin, key]);
      }
      for (const key of used) {
        const sheet = row.sheets.get(key);
        if (sheet) sheet.at = now;
      }
      for (const [key] of [...row.sheets].sort(([, a], [, b]) => a.at - b.at)) {
        if (row.size <= perOrigin) break;
        drop(key);
      }

      size += row.size;
      row.at = [...row.sheets.values()].reduce((newest, { at }) => Math.max(newest, at), 0);
      if (row.sheets.size) origins.put(row);
      else origins.delete(origin);

      const oldest = origins.index('at').openCursor();
      while (size > max) {
        const cursor = await done(oldest);
        if (!cursor) break;
        const { origin, size: freed } = cursor.value as Row;
        sheets.delete(sheetsOf(origin));
        cursor.delete();
        size -= freed;
        cursor.continue();
      }
      total.put(size, 'size');
      await finished(transaction);
    },

    async clear(): Promise<void> {
      const { transaction, origins, sheets, total } = await begin('readwrite');
      for (const store of [origins, sheets, total]) store.clear();
      await finished(transaction);
    },
  };
}
