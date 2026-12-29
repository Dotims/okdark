// Fixture server: tests/fixtures/ on origin A and again on origin B, for cross-origin sheets and frames.
//   ?delay=300                 the response waits that many milliseconds
//   headers.json next to a file adds response headers: { "index.html": { "Content-Security-Policy": "..." } }
//   /__slow-html/<fixture>     streams index.html in chunks with pauses (?chunks=6&pause=120)
//   big.css.mjs                makes big.css, which is not there itself: its default export is the text
// usage: node harness/server.mjs   (stays up until it is stopped)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const FIXTURES = path.resolve(import.meta.dirname, '../tests/fixtures');
export const PORT_A = 4173;
export const PORT_B = 4174;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
};

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const number = (value, fallback, max) => {
  const n = value === null ? NaN : Number(value);
  return Number.isFinite(n) ? Math.min(Math.max(n, 0), max) : fallback;
};

function extraHeaders(file) {
  try {
    const all = JSON.parse(fs.readFileSync(path.join(path.dirname(file), 'headers.json'), 'utf8'));
    return all[path.basename(file)] ?? {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

/** The file behind a URL path, or null when it is outside the root. */
function resolveFile(root, pathname) {
  const file = path.join(root, decodeURIComponent(pathname));
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  const isFolder = fs.existsSync(file) && fs.statSync(file).isDirectory();
  return isFolder ? path.join(file, 'index.html') : file;
}

/** What is in a file, or what its script writes, or null when there is neither. */
async function contentOf(file) {
  if (fs.existsSync(file)) return fs.readFileSync(file);
  const script = `${file}.mjs`;
  return fs.existsSync(script) ? (await import(pathToFileURL(script).href)).default : null;
}

async function streamSlowly(res, file, query) {
  const html = fs.readFileSync(file, 'utf8');
  const chunks = Math.max(1, number(query.get('chunks'), 6, 100));
  const pause = number(query.get('pause'), 120, 5000);
  const size = Math.ceil(html.length / chunks);
  res.writeHead(200, {
    'Content-Type': TYPES['.html'],
    'Cache-Control': 'no-store',
    ...extraHeaders(file),
  });
  for (let at = 0; at < html.length && !res.destroyed; at += size) {
    res.write(html.slice(at, at + size));
    await wait(pause);
  }
  res.end();
}

function handler(root, pages) {
  return async (req, res) => {
    try {
      const url = new URL(req.url, 'http://fixture');
      if (url.pathname === '/favicon.ico') return void res.writeHead(204).end();
      await wait(number(url.searchParams.get('delay'), 0, 30000));
      const slow = url.pathname.startsWith('/__slow-html/');
      const file = resolveFile(
        root,
        slow ? url.pathname.slice('/__slow-html'.length) : url.pathname,
      );
      const content = pages.get(url.pathname) ?? (file && (await contentOf(file)));
      if (content === null) {
        return void res.writeHead(404, { 'Content-Type': 'text/plain' }).end('not found');
      }
      if (slow) return void (await streamSlowly(res, file, url.searchParams));
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
        ...extraHeaders(file),
      });
      res.end(content);
    } catch (error) {
      if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain' });
      res.end(String(error));
    }
  };
}

const listen = (root, pages, port) =>
  new Promise((resolve, reject) => {
    const server = http.createServer(handler(root, pages));
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolve(server));
  });

/** Starts both origins. Port 0 picks a free port. `pages`: texts by path, which are in no file. */
export async function startServers({
  root = FIXTURES,
  ports = [PORT_A, PORT_B],
  pages = new Map(),
} = {}) {
  const servers = [];
  try {
    for (const port of ports) servers.push(await listen(root, pages, port));
  } catch (error) {
    for (const server of servers) server.close();
    throw error;
  }
  const [a, b] = servers.map((server) => `http://127.0.0.1:${server.address().port}`);
  return {
    a,
    b,
    close: () =>
      Promise.all(
        servers.map((server) => {
          server.closeAllConnections();
          return new Promise((resolve) => server.close(resolve));
        }),
      ),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { a, b } = await startServers();
  console.log(`origin A ${a}\norigin B ${b}`);
}
