// Vite dev/preview middleware that mirrors the production Nginx reverse-proxy contract
// for same-origin GitHub Releases access (/api/joby-firmware/...).
// Read-only and strictly allowlisted to Global JOBY & Global STM32 release assets.

import { Readable } from 'node:stream';
import {
  ALLOWED_REDIRECT_HOSTS,
  JOBY_PROXY_BASE,
  JOBY_RELEASES_API_URL,
  buildGitHubDownloadUrl,
  isAllowedJobyProxyTarget,
} from './joby-firmware.mjs';

const RELEASES_CACHE_TTL_MS = 5 * 60 * 1000;
const DOWNLOAD_PREFIX = `${JOBY_PROXY_BASE}/download/`;
const RELEASES_PATH = `${JOBY_PROXY_BASE}/releases`;
const REQUEST_HEADERS = {
  'User-Agent': 'watcherobot-wiki-joby-proxy/1.0',
  Accept: 'application/vnd.github+json',
};

export function parseJobyProxyRequest(urlString) {
  if (typeof urlString !== 'string') return null;
  const pathname = urlString.split('?')[0];
  if (pathname === RELEASES_PATH) {
    return { kind: 'releases' };
  }
  if (!pathname.startsWith(DOWNLOAD_PREFIX)) return null;
  const remainder = pathname.slice(DOWNLOAD_PREFIX.length);
  const parts = remainder.split('/');
  if (parts.length !== 2) return { kind: 'invalid' };
  let tag;
  let asset;
  try {
    tag = decodeURIComponent(parts[0]);
    asset = decodeURIComponent(parts[1]);
  } catch {
    return { kind: 'invalid' };
  }
  if (!isAllowedJobyProxyTarget(tag, asset)) {
    return { kind: 'invalid' };
  }
  return { kind: 'download', tag, asset };
}

async function fetchReleaseAssetSafe(githubUrl, fetchImpl = fetch) {
  const assetHeaders = {
    'User-Agent': REQUEST_HEADERS['User-Agent'],
    'Accept-Encoding': 'identity',
  };
  const first = await fetchImpl(githubUrl, {
    method: 'GET',
    redirect: 'manual',
    headers: assetHeaders,
    signal: AbortSignal.timeout(30_000),
  });

  if (first.status >= 300 && first.status < 400) {
    const location = first.headers.get('location');
    await first.body?.cancel?.().catch(() => {});
    if (!location) {
      throw new Error('GitHub redirect missing Location header');
    }
    const target = new URL(location);
    if (target.protocol !== 'https:' || !ALLOWED_REDIRECT_HOSTS.has(target.hostname.toLowerCase())) {
      throw new Error(`Blocked unexpected redirect host: ${target.hostname}`);
    }
    return fetchImpl(target.toString(), {
      method: 'GET',
      redirect: 'error',
      headers: assetHeaders,
      signal: AbortSignal.timeout(120_000),
    });
  }

  return first;
}

export function createJobyProxyHandler({ fetchImpl = fetch, nowImpl = Date.now } = {}) {
  let cachedReleases = { expiresAt: 0, status: 200, body: '' };

  function sendCachedStaleReleases(req, res) {
    res.statusCode = cachedReleases.status || 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Joby-Cache', 'STALE');
    res.end(req.method === 'HEAD' ? undefined : cachedReleases.body);
  }

  return async function jobyProxyMiddleware(req, res, next) {
    const parsed = parseJobyProxyRequest(req.url || '');
    if (!parsed) {
      next();
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.statusCode = 405;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Method not allowed' }));
      return;
    }

    if (parsed.kind === 'invalid') {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Invalid or disallowed JOBY firmware asset path' }));
      return;
    }

    if (parsed.kind === 'releases') {
      try {
        const now = nowImpl();
        if (cachedReleases.body && now < cachedReleases.expiresAt) {
          res.statusCode = cachedReleases.status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'public, max-age=300');
          res.setHeader('X-Joby-Cache', 'HIT');
          res.end(req.method === 'HEAD' ? undefined : cachedReleases.body);
          return;
        }
        const upstream = await fetchImpl(JOBY_RELEASES_API_URL, {
          headers: REQUEST_HEADERS,
          signal: AbortSignal.timeout(15_000),
        });
        const body = await upstream.text();
        if (upstream.ok) {
          let isValidArray = false;
          try {
            isValidArray = Array.isArray(JSON.parse(body));
          } catch {
            isValidArray = false;
          }
          if (isValidArray) {
            cachedReleases = {
              expiresAt: now + RELEASES_CACHE_TTL_MS,
              status: upstream.status,
              body,
            };
          }
          res.statusCode = upstream.status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', isValidArray ? 'public, max-age=300' : 'no-store');
          res.setHeader('X-Joby-Cache', 'MISS');
          res.end(req.method === 'HEAD' ? undefined : body);
          return;
        }
        if (cachedReleases.body) {
          sendCachedStaleReleases(req, res);
          return;
        }
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(req.method === 'HEAD' ? undefined : body);
      } catch (err) {
        if (cachedReleases.body) {
          sendCachedStaleReleases(req, res);
          return;
        }
        res.statusCode = 502;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: 'Upstream GitHub releases request failed', detail: String(err?.message || err) }));
      }
      return;
    }

    try {
      const githubUrl = buildGitHubDownloadUrl(parsed.tag, parsed.asset);
      const upstream = await fetchReleaseAssetSafe(githubUrl, fetchImpl);
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
      // Node fetch auto-decompresses compressed responses while keeping the upstream Content-Length header;
      // only forward Content-Length when the upstream response was not content-encoded.
      const contentEncoding = upstream.headers.get('content-encoding');
      const contentLength = upstream.headers.get('content-length');
      if (contentLength && !contentEncoding) {
        res.setHeader('Content-Length', contentLength);
      }
      res.setHeader('Cache-Control', upstream.ok ? 'public, max-age=3600' : 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      if (req.method === 'HEAD' || !upstream.body) {
        await upstream.body?.cancel?.().catch(() => {});
        res.end();
        return;
      }
      const stream = Readable.fromWeb(upstream.body);
      stream.on('error', err => {
        if (!res.headersSent) {
          res.statusCode = 502;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Upstream stream failed', detail: String(err?.message || err) }));
        } else {
          res.destroy(err);
        }
      });
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.pipe(res);
    } catch (err) {
      res.statusCode = 502;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ error: 'Upstream GitHub asset download failed', detail: String(err?.message || err) }));
    }
  };
}

function attachJobyProxyMiddleware(middlewares) {
  middlewares.use(createJobyProxyHandler());
}

export function jobyFirmwareDevProxyPlugin() {
  return {
    name: 'joby-firmware-dev-proxy',
    configureServer(server) {
      attachJobyProxyMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachJobyProxyMiddleware(server.middlewares);
    },
  };
}
