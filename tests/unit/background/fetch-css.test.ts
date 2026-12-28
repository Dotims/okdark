import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCss } from '../../../src/background/fetch-css.ts';

describe('fetchCss', () => {
  const page = 'https://example.com';
  const target = 'https://cdn.example.net/a.css';

  type Given = { body?: BodyInit | null; type?: string | null; status?: number; length?: number };

  function serve({ body = 'a{color:red}', type = 'text/css', status = 200, length }: Given = {}) {
    const calls: { url: string; init: RequestInit }[] = [];
    vi.stubGlobal('fetch', async (request: string, init: RequestInit) => {
      calls.push({ url: request, init });
      const headers = new Headers();
      if (type !== null) headers.set('content-type', type);
      if (length !== undefined) headers.set('content-length', String(length));
      return new Response(body, { status, headers });
    });
    return calls;
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('gives the text and the URL', async () => {
    serve();
    expect(await fetchCss(target, page)).toEqual({
      ok: true,
      text: 'a{color:red}',
      finalUrl: target,
    });
  });

  it('sends no credentials and no referrer', async () => {
    const calls = serve();
    await fetchCss(target, page);
    expect(calls[0]?.init).toMatchObject({
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'default',
    });
  });

  it('leaves no trace of an incognito tab in the HTTP cache', async () => {
    const calls = serve();
    await fetchCss(target, page, { incognito: true });
    expect(calls[0]?.init.cache).toBe('no-store');
  });

  it('asks the network nothing when the URL itself is refused', async () => {
    const calls = serve();
    expect(await fetchCss('https://localhost/a.css', page)).toEqual({
      ok: false,
      reason: 'private host',
    });
    expect(calls).toEqual([]);
  });

  it.each(['http://192.168.1.1/a.css', 'https://cdn.example.org/a.css'])(
    'asks nothing at %s when a redirect leads there',
    async (location) => {
      const asked: string[] = [];
      // Does with a redirect what the browser does with it.
      const network = async (url: string, init: RequestInit): Promise<Response> => {
        asked.push(url);
        if (url !== target) return new Response('a{}', { headers: { 'content-type': 'text/css' } });
        if (init.redirect !== 'manual') return network(location, init);
        const opaque = { type: 'opaqueredirect', status: 0, ok: false };
        return Object.defineProperties(
          new Response(null),
          Object.fromEntries(Object.entries(opaque).map(([name, value]) => [name, { value }])),
        );
      };
      vi.stubGlobal('fetch', network);
      expect(await fetchCss(target, page)).toEqual({ ok: false, reason: 'redirect' });
      expect(asked).toEqual([target]);
    },
  );

  it.each(['text/css', 'TEXT/CSS', 'text/css; charset=utf-8', 'text/css ;charset=utf-8'])(
    'takes the content type "%s"',
    async (type) => {
      serve({ type });
      expect(await fetchCss(target, page)).toMatchObject({ ok: true });
    },
  );

  it.each(['text/html', 'text/plain', 'text/css-x', 'text/cssx', 'application/text/css', '', null])(
    'refuses the content type %j',
    async (type) => {
      serve({ type });
      expect(await fetchCss(target, page)).toEqual({ ok: false, reason: 'type' });
    },
  );

  it.each([404, 500])('gives no body for status %i', async (status) => {
    serve({ status });
    expect(await fetchCss(target, page)).toEqual({ ok: false, reason: `http ${status}` });
  });

  it('takes a body as long as the limit and nothing longer', async () => {
    serve({ body: 'x'.repeat(100) });
    expect(await fetchCss(target, page, { limit: 100 })).toMatchObject({ ok: true });
    expect(await fetchCss(target, page, { limit: 99 })).toEqual({ ok: false, reason: 'too large' });
  });

  it('stops reading at the limit', async () => {
    let sent = 0;
    let cancelled = false;
    const body = new ReadableStream({
      pull(controller) {
        sent += 10;
        controller.enqueue(new Uint8Array(10));
      },
      cancel() {
        cancelled = true;
      },
    });
    serve({ body });
    expect(await fetchCss(target, page, { limit: 50 })).toEqual({ ok: false, reason: 'too large' });
    expect(sent).toBeLessThan(200);
    expect(cancelled).toBe(true);
  });

  it('believes a content-length that is over the limit', async () => {
    serve({ length: 100 });
    expect(await fetchCss(target, page, { limit: 100 })).toMatchObject({ ok: true });
    serve({ length: 101 });
    expect(await fetchCss(target, page, { limit: 100 })).toEqual({
      ok: false,
      reason: 'too large',
    });
  });

  it('gives an empty text for an empty body', async () => {
    serve({ body: null });
    expect(await fetchCss(target, page)).toMatchObject({ ok: true, text: '' });
  });

  it('answers when the network fails or takes too long', async () => {
    vi.stubGlobal('fetch', async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(await fetchCss(target, page)).toEqual({ ok: false, reason: 'network' });

    vi.stubGlobal('fetch', (_url: string, { signal }: { signal: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason));
      });
    });
    expect(await fetchCss(target, page, { timeout: 5 })).toEqual({ ok: false, reason: 'timeout' });
  });

  describe('encoding', () => {
    const latin = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
    const text = async (given: Given) => {
      serve(given);
      const reply = await fetchCss(target, page);
      return reply.ok ? reply.text : reply.reason;
    };

    it('is UTF-8 when nothing else is said', async () => {
      expect(await text({ body: '.zażółć{}' })).toBe('.zażółć{}');
    });

    it('comes from the header first, then from @charset', async () => {
      const type = 'text/css; charset="iso-8859-2"';
      expect(await text({ body: latin('.\xb1{}'), type })).toBe('.ą{}');
      expect(await text({ body: latin('@charset "iso-8859-2";.\xb1{}') })).toContain('.ą{}');
      const body = latin('@charset "iso-8859-1";.\xb1{}');
      expect(await text({ body, type })).toContain('.ą{}');
    });

    it('is UTF-8 when a byte order mark says so', async () => {
      const body = latin('\xef\xbb\xbf.\xc4\x85{}');
      expect(await text({ body, type: 'text/css; charset=iso-8859-1' })).toBe('.ą{}');
    });

    it('is UTF-8 when the name is unknown or cannot be true', async () => {
      expect(await text({ body: '.ą{}', type: 'text/css; charset=nonsense' })).toBe('.ą{}');
      expect(await text({ body: '@charset "UTF-16";.ą{}' })).toContain('.ą{}');
    });
  });
});
