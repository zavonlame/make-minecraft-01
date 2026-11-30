// Role: a development-only static server for game/, so the isle can be played in a browser without a build step.
// Standard library only (Node 22+): `node serve.ts` publishes game/ on http://localhost:8080, or pass
// `--port N` for another port. It serves the MIME types a canvas game needs, refuses any path that would
// climb out of game/, sets a short Cache-Control per file kind and an ETag per file (so a repeat module load
// answers 304 instead of resending it), answers GET /health with "ok", GET /version with the game's build
// name and version, and otherwise stays out of the way. Pass 2b adds that version endpoint and gzip for text
// files: when the client accepts it, JS/HTML/CSS/JSON are compressed on the fly and marked
// `Vary: Accept-Encoding`, so repeat module loads are smaller without a build step. Not for the internet.
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGzip } from 'node:zlib';

/** The build this server publishes; main.ts stamps the same name and version into the dossier. */
export const VERSION = { name: 'skyfall-isle', version: '2.0.0', stage: 'pass-2b' };

/** The only directory this server will ever read from. */
const GAME_ROOT = resolve(fileURLToPath(new URL('./game', import.meta.url)));

const DEFAULT_PORT = 8080;
const LOOPBACK = '127.0.0.1';

/** Extension → Content-Type, covering everything a browser game ships. */
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

/** Every regular file under game/, as URL paths, sorted — the 404 page's map of the entry. */
function listGameFiles(dir: string = GAME_ROOT, prefix = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const urlPath = `${prefix}/${entry.name}`;
    if (entry.isDirectory()) found.push(...listGameFiles(join(dir, entry.name), urlPath));
    else if (entry.isFile()) found.push(urlPath);
  }
  return found.sort();
}

const GAME_FILES = listGameFiles();

/** Escape the few characters that matter in the 404 page's text and links. */
function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** A 404 that tells the player what does exist, rather than a bare four words. */
function notFoundPage(pathname: string): string {
  const links = GAME_FILES.map((file) => `<li><a href="${escapeHtml(file)}">${escapeHtml(file)}</a></li>`).join('\n');
  return `<!doctype html>
<meta charset="utf-8">
<title>404 — Skyfall Isle</title>
<style>
  body { margin: 40px auto; max-width: 720px; padding: 0 20px; background: #140c26; color: #fff2dc; font: 15px/1.6 system-ui, sans-serif; }
  a { color: #ffd8a0; }
  code { background: #241a3a; padding: 2px 6px; border-radius: 4px; }
  ul { columns: 2; }
</style>
<h1>404 — not found</h1>
<p><code>${escapeHtml(pathname)}</code> is not in the game folder. <a href="/">Start at the isle</a>.</p>
<h2>Game files</h2>
<ul>
${links}
</ul>`;
}

/** Read `--port N` from the command line, falling back to the default for anything unusable. */
function pickPort(argv) {
  const flag = argv.indexOf('--port');
  if (flag === -1) return DEFAULT_PORT;
  const value = Number(argv[flag + 1]);
  return Number.isInteger(value) && value > 0 && value < 65536 ? value : DEFAULT_PORT;
}

/** Turn a URL pathname into an absolute file path, or null if it would escape GAME_ROOT. */
function fileFor(pathname) {
  const candidate = resolve(join(GAME_ROOT, normalize(pathname)));
  if (candidate !== GAME_ROOT && !candidate.startsWith(GAME_ROOT + sep)) return null;
  return candidate;
}

/** The stat record for a regular file, or null when it is missing or not a file. */
function statOf(file) {
  try {
    const stats = statSync(file);
    return stats.isFile() ? stats : null;
  } catch {
    return null;
  }
}

/** A weak validator that changes whenever the file's size or modification time does. */
function etagOf(stats) {
  return `W/"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
}

/** Text-like files worth gzipping; images and fonts are already compressed. */
function isCompressible(extension) {
  const type = CONTENT_TYPES[extension] ?? '';
  return type.startsWith('text/') || extension === '.json' || extension === '.map' || extension === '.svg';
}

/** Whether this request's Accept-Encoding names gzip. */
function acceptsGzip(request) {
  return /\bgzip\b/i.test(String(request.headers['accept-encoding'] ?? ''));
}

const port = pickPort(process.argv.slice(2));

createServer((request, response) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.writeHead(405, { allow: 'GET, HEAD', 'content-type': 'text/plain; charset=utf-8' });
    response.end('method not allowed');
    return;
  }

  const url = new URL(request.url ?? '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end('bad request');
    return;
  }

  // The build identity, so a browser or a curl can name the exact code it is looking at.
  if (pathname === '/version') {
    const body = JSON.stringify(VERSION);
    const headers: Record<string, string> = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'etag': `W/"${Date.now().toString(16)}"`,
    };
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : `${body}\n`);
    return;
  }

  // A tiny liveness endpoint: the game has no backend, so this only proves the server is up.
  if (pathname === '/health') {
    response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : 'ok');
    return;
  }

  // Directory-style URLs resolve to index.html, as a static host would.
  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = fileFor(pathname);
  if (!file) {
    response.writeHead(403).end('forbidden');
    return;
  }

  const stats = statOf(file);
  if (stats === null) {
    response.writeHead(404, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(request.method === 'HEAD' ? undefined : notFoundPage(pathname));
    return;
  }

  // The page itself is revalidated every load, so an edit shows on refresh; static assets may be reused
  // briefly. Nothing is long-cached, which keeps local play honest while cutting repeat-module round trips.
  const extension = extname(file).toLowerCase();
  const cacheControl = extension === '.html' ? 'no-cache' : 'public, max-age=300';
  const etag = etagOf(stats);
  const gzip = request.method === 'GET' && isCompressible(extension) && acceptsGzip(request);

  // A matching validator means the browser already has this exact file: answer 304 and send no body.
  if (request.headers['if-none-match'] === etag) {
    response.writeHead(304, { etag, 'cache-control': cacheControl, vary: 'Accept-Encoding' });
    response.end();
    return;
  }

  const headers = {
    'content-type': CONTENT_TYPES[extension] ?? 'application/octet-stream',
    'cache-control': cacheControl,
    etag,
    vary: 'Accept-Encoding',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'no-referrer',
  };
  if (gzip) headers['content-encoding'] = 'gzip';
  else headers['content-length'] = String(stats.size);

  response.writeHead(200, headers);
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  const stream = createReadStream(file);
  if (gzip) stream.pipe(createGzip()).pipe(response);
  else stream.pipe(response);
}).listen(port, LOOPBACK, () => {
  console.log(`game/ is on http://localhost:${port}`);
});
