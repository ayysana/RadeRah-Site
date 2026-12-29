#!/usr/bin/env node
/**
 * Phase 18 — staging rehearsal static server.
 *
 * Serves the PRODUCTION web build (dist/) the way deploy/nginx.conf does in
 * the docker stack: immutable caching for hashed assets, SPA fallback to
 * index.html for everything else, and /api reverse-proxied to the API so the
 * browser talks to one origin (session cookies never cross origins).
 *
 * It exists so `pnpm test:staging` can rehearse the production deployment
 * shape (built bundle + built API + hardened env + same-origin proxy) on a
 * machine without Docker. It is a test harness, not a production server.
 *
 *   PORT=8080 API_TARGET=http://localhost:4000 node e2e/staging-server.mjs
 */
import http from 'node:http';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(repoRoot, 'dist');
const PORT = Number(process.env.PORT ?? 8080);
const API_TARGET = new URL(process.env.API_TARGET ?? 'http://localhost:4000');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

async function serveStatic(req, res, pathname) {
  // Never serve dotfiles (mirrors nginx).
  if (pathname.split('/').some((part) => part.startsWith('.'))) {
    res.writeHead(404).end();
    return;
  }
  const immutable = pathname.startsWith('/assets/') || pathname.startsWith('/fonts/');
  let filePath = path.join(DIST, path.normalize(pathname).replace(/^(\.\.[/\\])+/, ''));
  try {
    const stat = await fs.stat(filePath).catch(() => null);
    if (stat?.isDirectory() || !stat) {
      // SPA (hash routing) — fall back to index.html like nginx try_files.
      filePath = path.join(DIST, 'index.html');
      if (!(await fs.stat(filePath).catch(() => null))) {
        res.writeHead(500, { 'content-type': 'text/plain' }).end('dist/ missing — run pnpm build\n');
        return;
      }
    }
    const body = await fs.readFile(filePath);
    const headers = {
      ...SECURITY_HEADERS,
      'content-type': MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': immutable
        ? 'public, max-age=31536000, immutable'
        : 'no-cache',
    };
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' }).end('not found\n');
  }
}

function proxyApi(req, res) {
  const outgoing = {
    method: req.method,
    protocol: API_TARGET.protocol,
    hostname: API_TARGET.hostname,
    port: API_TARGET.port,
    path: req.url,
    headers: {
      ...req.headers,
      // The browser only ever sees this server's origin.
      host: `${API_TARGET.hostname}:${API_TARGET.port}`,
    },
  };
  const upstream = http.request(outgoing, (up) => {
    res.writeHead(up.statusCode ?? 502, up.headers);
    up.pipe(res);
  });
  upstream.on('error', () => {
    res.writeHead(502, { 'content-type': 'application/json' }).end(
      JSON.stringify({ error: 'api_unreachable' }),
    );
  });
  req.pipe(upstream);
}

const server = http.createServer((req, res) => {
  const { pathname } = new URL(req.url, `http://localhost:${PORT}`);
  if (pathname === '/healthz') {
    res.writeHead(200, { 'content-type': 'text/plain' }).end('ok\n');
    return;
  }
  if (pathname.startsWith('/api/')) {
    proxyApi(req, res);
    return;
  }
  void serveStatic(req, res, pathname);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`staging: dist/ on :${PORT}, /api → ${API_TARGET}`);
});
