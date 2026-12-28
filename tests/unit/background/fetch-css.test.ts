import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchCss, isPrivateHost, refusal } from '../../../src/background/fetch-css.ts';

describe('isPrivateHost', () => {
  // Through the URL parser, as in the worker: it turns every way to write an address into one.
  const isPrivate = (host: string) => isPrivateHost(new URL(`http://${host}/`).hostname);

  it.each([
    'localhost',
    'LOCALHOST.',
    'app.localhost',
    'nas.local',
    'nas.local.',
    'router',
    'wiki.corp',
    'a.b.internal',
    'printer.home.arpa',
    '0.0.0.0',
    '10.0.0.1',
    '10.255.255.255',
    '100.64.0.1',
    '100.127.255.255',
    '127.0.0.1',
    '127.255.0.3',
    '169.254.169.254',
    '172.16.0.1',
    '172.31.255.255',
    '192.168.0.1',
    // The same addresses in other clothes.
    '2130706433',
    '0177.0.0.1',
    '0x7f.0.0.1',
    '0x7f000001',
    '127.1',
    '10.1',
    '3232235777',
    '0300.0250.1.1',
    '127。0。0。1',
    '%31%32%37.0.0.1',
    '[::1]',
    '[::]',
    '[0:0:0:0:0:0:0:1]',
    '[::ffff:127.0.0.1]',
    '[::ffff:c0a8:0101]',
    '[::ffff:10.0.0.1]',
    '[::127.0.0.1]',
    '[64:ff9b::192.168.1.1]',
    // A translator of the network's own (RFC 8215).
    '[64:ff9b:1::808:808]',
    '[64:ff9b::1:808:808]',
    '[fc00::1]',
    '[fdff:ffff::1]',
    '[fe80::1]',
    '[febf::1]',
    '[fec0::1]',
  ])('%s is private', (host) => {
    expect(isPrivate(host)).toBe(true);
  });

  it.each([
    'example.com',
    'example.com.',
    'localhost.example.com',
    'local.example.com',
    'mylocal.com',
    'notlocal',
    '1.1.1.1',
    '9.255.255.255',
    '11.0.0.1',
    '100.63.255.255',
    '100.128.0.1',
    '126.255.255.255',
    '128.0.0.1',
    '169.253.1.1',
    '169.255.1.1',
    '172.15.255.255',
    '172.32.0.1',
    '192.167.255.255',
    '192.169.0.1',
    '193.168.0.1',
    '[2001:4860:4860::8888]',
    '[::ffff:8.8.8.8]',
    '[64:ff9b::8.8.8.8]',
    '[64:1::7f00:1]',
    '[65:ff9b::7f00:1]',
    '[1::ffff:7f00:1]',
    '[1::7f00:1]',
    '[0:0:0:0:1:0:7f00:1]',
    '[::1:7f00:1]',
    '[fbff::1]',
    '[fe00::1]',
    '[fe7f::1]',
    '[ff02::1]',
  ])('%s is %s', (host) => {
    // A name without a dot cannot be public.
    expect(isPrivate(host)).toBe(host === 'notlocal');
  });

  it('takes an address it cannot read for private', () => {
    expect(isPrivateHost('[junk]')).toBe(true);
  });
});

describe('refusal', () => {
  const page = 'https://example.com';

  it.each([
    ['https://cdn.example.net/a.css', page],
    ['https://cdn.example.net:8443/a.css', page],
    ['http://cdn.example.net/a.css', 'http://example.com'],
    ['http://cdn.example.net/a.css', 'file://'],
    ['https://cdn.example.net/a.css', 'null'],
    // The page itself lives there.
    ['http://192.168.1.1/a.css', 'http://192.168.1.1'],
    ['http://localhost:4000/a.css', 'http://localhost:3000'],
    ['https://localhost:4000/a.css', 'https://localhost'],
    ['http://[::1]:4000/a.css', 'http://[::1]'],
  ])('lets %s through for %s', (url, origin) => {
    expect(refusal(url, origin)).toBeNull();
  });

  it.each([
    ['', page, 'bad url'],
    ['/a.css', page, 'bad url'],
    ['https://', page, 'bad url'],
    ['http://1.2.3.4.5/', 'http://example.com', 'bad url'],
    ['file:///etc/passwd', page, 'scheme'],
    ['data:text/css,a{}', page, 'scheme'],
    ['blob:https://example.com/1', page, 'scheme'],
    ['ftp://example.com/a.css', page, 'scheme'],
    ['chrome-extension://abc/a.css', page, 'scheme'],
    ['javascript:0', page, 'scheme'],
    ['https://user@cdn.example.net/a.css', page, 'credentials'],
    ['https://:pass@cdn.example.net/a.css', page, 'credentials'],
    ['http://cdn.example.net/a.css', page, 'insecure'],
    ['http://example.com/a.css', page, 'insecure'],
    ['http://cdn.example.net/a.css', 'null', 'insecure'],
    ['https://127.0.0.1/a.css', page, 'private host'],
    ['https://127.0.0.1/a.css', 'null', 'private host'],
    ['http://localhost/a.css', 'file://', 'private host'],
    ['http://2130706433/a.css', 'http://example.com', 'private host'],
    ['http://[::ffff:7f00:1]/a.css', 'http://example.com', 'private host'],
    ['http://192.168.1.2/a.css', 'http://192.168.1.1', 'private host'],
    ['http://127.0.0.1/a.css', 'http://localhost', 'private host'],
    ['http://nas.local/a.css', 'http://example.com', 'private host'],
  ])('refuses %s for %s: %s', (url, origin, reason) => {
    expect(refusal(url, origin)).toBe(reason);
  });
});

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
      expect(await fetchCss(target, page)).toEqual({ ok: false, reason: 'not text/css' });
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
