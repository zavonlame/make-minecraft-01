// Role: a development-only static server for game/, so the isle can be played in a browser without a build step.
// Standard library only (Node 22+): `node serve.ts` publishes game/ on http://localhost:8080, or pass
// `--port N` for another port. It serves the MIME types a canvas game needs, refuses any path that would
// climb out of game/, and otherwise stays out of the way. Not intended to face the internet.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.txt': 'text/plain; charset=utf-8',
};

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

/** Byte length of a regular file, or null when it is missing or not a file. */
function sizeOf(file) {
  try {
    const stats = statSync(file);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

const port = pickPort(process.argv.slice(2));

createServer((request, response) => {
  const url = new URL(request.url ?? '/', 'http://localhost');
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    response.writeHead(400).end('bad request');
    return;
  }

  // Directory-style URLs resolve to index.html, as a static host would.
  if (pathname.endsWith('/')) pathname += 'index.html';

  const file = fileFor(pathname);
  if (!file) {
    response.writeHead(403).end('forbidden');
    return;
  }

  const size = sizeOf(file);
  if (size === null) {
    response.writeHead(404).end('not found');
    return;
  }

  response.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'content-length': size,
    'cache-control': 'no-store',
  });
  createReadStream(file).pipe(response);
}).listen(port, LOOPBACK, () => {
  console.log(`game/ is on http://localhost:${port}`);
});
