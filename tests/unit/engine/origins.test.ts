import { beforeEach, expect, it, vi } from 'vitest';

type Origins = typeof import('../../../src/engine/origins.ts');

let asked: string[] = [];
let isReachable = true;
/** Reports that the browser has kept from before the engine was there. */
let kept: { disposition: string; blockedURL: string }[] = [];

/** The module as a page with this origin has it. */
async function on(origin: string): Promise<Origins> {
  vi.resetModules();
  vi.stubGlobal('self', { origin });
  vi.stubGlobal(
    'ReportingObserver',
    class {
      observe() {}
      disconnect() {}
      takeRecords = () => kept.map((body) => ({ body }));
    },
  );
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    if (!isReachable) throw new TypeError('no');
    return new Response(null);
  });
  return import('../../../src/engine/origins.ts');
}

const violation = (blockedURI: string, disposition = 'enforce') =>
  ({ blockedURI, disposition }) as SecurityPolicyViolationEvent;
const CDN = 'https://cdn.example/a.css';

beforeEach(() => {
  asked = [];
  isReachable = true;
  kept = [];
});

it('files of the own site may be asked for, with and without www', async () => {
  const { mayAsk } = await on('https://www.site.example');
  expect(mayAsk('https://site.example/a.css')).toBe(true);
  expect(mayAsk('https://static.site.example:8080/a.css')).toBe(true);
  expect(mayAsk('https://othersite.example/a.css')).toBe(false);
  expect(mayAsk('https://site.example.evil.test/a.css')).toBe(false);
  expect(mayAsk('data:text/css,a{}')).toBe(false);
  expect(mayAsk('no address')).toBe(false);
});

it('a document without an origin has no site of its own', async () => {
  const { mayAsk } = await on('null');
  expect(mayAsk('https://null/a.css')).toBe(false);
  expect(mayAsk(CDN)).toBe(false);
});

it('another origin may be asked once the browser has loaded something from it', async () => {
  const { hasLoaded, mayAsk, onOrigin } = await on('https://site.example');
  const heard = vi.fn();
  onOrigin(heard);
  hasLoaded('');
  hasLoaded('data:image/gif;base64,AA');
  expect(heard).not.toHaveBeenCalled();
  hasLoaded('https://cdn.example/logo.png');
  hasLoaded('https://cdn.example/other.png');
  expect(heard).toHaveBeenCalledTimes(1);
  expect(mayAsk(CDN)).toBe(true);
  expect(mayAsk('http://cdn.example/a.css')).toBe(false);
});

it('what the policy has stopped may not be asked for, whatever else was loaded', async () => {
  const { hasLoaded, isStopped, mayAsk, onPolicy } = await on('https://site.example');
  hasLoaded('https://cdn.example/logo.png');
  onPolicy(violation(CDN, 'report'));
  expect(mayAsk(CDN)).toBe(true);
  onPolicy(violation(CDN));
  expect(mayAsk(CDN)).toBe(false);
  expect(isStopped(`${CDN}#part`)).toBe(true);
  expect(mayAsk('https://cdn.example/b.css')).toBe(true);
  // the page has tried again, and it was allowed
  hasLoaded(CDN);
  expect(mayAsk(CDN)).toBe(true);
});

it('whoever waits hears both answers', async () => {
  const { hasLoaded, onPolicy, untilKnown } = await on('https://site.example');
  const own = untilKnown('https://site.example/a.css');
  const [good, bad] = [untilKnown(CDN), untilKnown('https://evil.example/a.css')];
  await expect(own).resolves.toBe(true);
  onPolicy(violation('https://evil.example/a.css'));
  await expect(bad).resolves.toBe(false);
  hasLoaded('https://cdn.example/logo.png');
  await expect(good).resolves.toBe(true);
});

it('tries to load a file that nobody has said anything about', async () => {
  const { mayAsk, tryLoading } = await on('https://site.example');
  await expect(tryLoading(CDN)).resolves.toBe(true);
  expect(mayAsk(CDN)).toBe(true);
  isReachable = false;
  await expect(tryLoading('https://gone.example/a.css')).resolves.toBe(false);
  expect(mayAsk('https://gone.example/a.css')).toBe(false);
});

it('looks at older reports of the policy before it tries', async () => {
  const { tryLoading } = await on('https://site.example');
  kept = [
    { disposition: 'enforce', blockedURL: CDN },
    { disposition: 'report', blockedURL: 'https://fine.example/a.css' },
  ];
  await expect(tryLoading(CDN)).resolves.toBe(false);
  expect(asked).toEqual([]);
  await expect(tryLoading('https://fine.example/a.css')).resolves.toBe(true);
});

it('tries nothing when the browser has forgotten some of the reports', async () => {
  const { hasLoaded, mayAsk, tryLoading, untilKnown } = await on('https://site.example');
  const report = { disposition: 'report', blockedURL: 'https://fine.example/a.css' };
  kept = Array(99).fill(report);
  await expect(tryLoading('https://other.example/a.css')).resolves.toBe(true);
  kept.push(report);
  const waits = untilKnown(CDN);
  await expect(tryLoading(CDN)).resolves.toBe(false);
  // the cover of the page must not wait for it
  await expect(waits).resolves.toBe(false);
  expect(asked).toEqual(['https://other.example/a.css']);
  // it can still turn out to be fine
  hasLoaded(CDN);
  expect(mayAsk(CDN)).toBe(true);
});
