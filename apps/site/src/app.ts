import { SITE_JS } from './client';
import { DEFAULT_SITE_CONFIG, type SiteConfig } from './config';
import { renderFaviconSvg } from './garden-svg';
import { renderLandingPage, renderNotFoundPage, renderPrivacyPage, WAITLIST_SUCCESS_MESSAGE } from './pages';
import { SITE_CSS } from './styles';
import { normalizeEmail, WaitlistInputSchema, type WaitlistStore } from './waitlist';

export interface FontAssets {
  literataNormal: ArrayBuffer | Uint8Array;
  literataItalic: ArrayBuffer | Uint8Array;
  figtreeNormal: ArrayBuffer | Uint8Array;
}

export interface SiteDeps {
  waitlist: WaitlistStore;
  oauthMetadataJson: string;
  fonts: FontAssets;
  ogImage?: ArrayBuffer | Uint8Array;
  config?: SiteConfig;
  assetVersion?: string;
  now?: () => number;
}

const MAX_BODY_BYTES = 4096;
const ROBOTS_TXT = 'User-agent: *\nAllow: /\n';

const CSP = [
  "default-src 'none'",
  "style-src 'self'",
  "script-src 'self'",
  "font-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Deterministic 32-bit FNV-1a hex digest so asset cache-busting updates automatically on content changes. */
export function computeAssetVersion(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

const DEFAULT_ASSET_VERSION = computeAssetVersion(`${SITE_CSS}\0${SITE_JS}`);

function htmlResponse(method: string, body: string, status: number, cacheControl: string, robotsNoIndex: boolean): Response {
  const headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
    'cache-control': `${cacheControl}, no-transform`,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'content-security-policy': CSP,
  };
  if (robotsNoIndex) headers['x-robots-tag'] = 'noindex';
  return new Response(method === 'HEAD' ? null : body, { status, headers });
}

function assetResponse(method: string, body: BodyInit, contentType: string, cacheControl: string, extraHeaders?: Record<string, string>): Response {
  return new Response(method === 'HEAD' ? null : body, {
    status: 200,
    headers: {
      'content-type': contentType,
      'cache-control': cacheControl,
      'x-content-type-options': 'nosniff',
      ...extraHeaders,
    },
  });
}

function jsonResponse(data: unknown, status: number, robotsNoIndex: boolean): Response {
  const headers: Record<string, string> = {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  };
  if (robotsNoIndex) headers['x-robots-tag'] = 'noindex';
  return new Response(JSON.stringify(data), { status, headers });
}

function methodNotAllowed(allow: string): Response {
  return new Response('Method not allowed', {
    status: 405,
    headers: {
      allow,
      'content-type': 'text/plain; charset=utf-8',
      'x-content-type-options': 'nosniff',
    },
  });
}

async function readBoundedText(request: Request): Promise<{ ok: true; text: string } | { ok: false; status: 413 }> {
  const lenHeader = request.headers.get('content-length');
  if (lenHeader) {
    const parsedLen = Number(lenHeader);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      return { ok: false, status: 413 };
    }
  }
  const reader = request.body?.getReader();
  if (!reader) return { ok: true, text: '' };
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(merged) };
}

function extractWaitlistFields(contentType: string, text: string): unknown {
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  }
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const params = new URLSearchParams(text);
    return {
      email: params.get('email') ?? undefined,
      website: params.get('website') ?? undefined,
    };
  }
  return null;
}

function wantsJson(request: Request): boolean {
  const accept = request.headers.get('accept') ?? '';
  const contentType = request.headers.get('content-type') ?? '';
  return accept.includes('application/json') || contentType.includes('application/json');
}

function getWaitlistError(code: string | null): string | undefined {
  if (code === 'invalid') return 'Please enter a valid email address.';
  if (code === 'unavailable') return 'Could not save your email right now. Please try again.';
  return undefined;
}

export function createSiteHandler(deps: SiteDeps) {
  const now = deps.now ?? Date.now;
  const config = deps.config ?? DEFAULT_SITE_CONFIG;
  const assetVersion = deps.assetVersion ?? DEFAULT_ASSET_VERSION;
  const faviconSvg = renderFaviconSvg();

  return async function handleRequest(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const { method } = request;

    try {
      if (pathname === '/api/waitlist') {
        if (method !== 'POST') return methodNotAllowed('POST');
        if (request.headers.get('sec-fetch-site') === 'cross-site') {
          return wantsJson(request)
            ? jsonResponse({ success: false, error: { message: 'Cross-site requests are not allowed.', code: 'FORBIDDEN' } }, 403, config.robotsNoIndex)
            : new Response('Forbidden', { status: 403, headers: { 'content-type': 'text/plain; charset=utf-8' } });
        }

        const contentType = (request.headers.get('content-type') ?? '').toLowerCase();
        let fields: unknown = null;
        if (contentType.includes('multipart/form-data')) {
          const lenHeader = Number(request.headers.get('content-length') ?? '0');
          if (Number.isFinite(lenHeader) && lenHeader > MAX_BODY_BYTES) {
            return wantsJson(request)
              ? jsonResponse({ success: false, error: { message: 'Request body too large.', code: 'PAYLOAD_TOO_LARGE' } }, 413, config.robotsNoIndex)
              : new Response('Request body too large', { status: 413 });
          }
          const form = await request.formData().catch(() => null);
          if (!form) fields = null;
          else {
            const emailVal = form.get('email');
            const webVal = form.get('website');
            fields = {
              email: typeof emailVal === 'string' ? emailVal : undefined,
              website: typeof webVal === 'string' ? webVal : undefined,
            };
          }
        } else {
          const bounded = await readBoundedText(request);
          if (!bounded.ok) {
            return wantsJson(request)
              ? jsonResponse({ success: false, error: { message: 'Request body too large.', code: 'PAYLOAD_TOO_LARGE' } }, 413, config.robotsNoIndex)
              : new Response('Request body too large', { status: 413 });
          }
          fields = extractWaitlistFields(contentType, bounded.text);
        }

        const parsed = WaitlistInputSchema.safeParse(fields);
        if (!parsed.success) {
          const firstIssue = parsed.error.issues[0]?.message ?? 'Enter a valid email address.';
          if (wantsJson(request)) {
            return jsonResponse({ success: false, error: { message: firstIssue, code: 'INVALID_EMAIL' } }, 400, config.robotsNoIndex);
          }
          return new Response(null, {
            status: 303,
            headers: { location: '/?waitlist_error=invalid#waitlist', 'cache-control': 'no-store' },
          });
        }

        // Silent honeypot drop: reply identically without writing to D1.
        if (parsed.data.website && parsed.data.website.trim().length > 0) {
          if (wantsJson(request)) {
            return jsonResponse({ success: true, data: { message: WAITLIST_SUCCESS_MESSAGE } }, 200, config.robotsNoIndex);
          }
          return new Response(null, {
            status: 303,
            headers: { location: '/?joined=1#waitlist', 'cache-control': 'no-store' },
          });
        }

        const email = parsed.data.email;
        const { created } = await deps.waitlist.add({
          email,
          emailNormalized: normalizeEmail(email),
          createdAt: now(),
        });
        console.log(JSON.stringify({ event: 'waitlist_signup', created }));

        if (wantsJson(request)) {
          return jsonResponse({ success: true, data: { message: WAITLIST_SUCCESS_MESSAGE } }, 200, config.robotsNoIndex);
        }
        return new Response(null, {
          status: 303,
          headers: { location: '/?joined=1#waitlist', 'cache-control': 'no-store' },
        });
      }

      if (pathname === '/') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        const joined = url.searchParams.get('joined') === '1';
        const error = getWaitlistError(url.searchParams.get('waitlist_error'));
        const html = renderLandingPage({ joined, error, assetVersion, config });
        return htmlResponse(method, html, 200, joined || error ? 'no-store' : 'public, max-age=300', config.robotsNoIndex);
      }

      if (pathname === '/privacy') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return htmlResponse(method, renderPrivacyPage({ assetVersion, config }), 200, 'public, max-age=300', config.robotsNoIndex);
      }

      if (pathname === '/robots.txt') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, ROBOTS_TXT, 'text/plain; charset=utf-8', 'public, max-age=3600');
      }

      if (pathname === '/oauth-client-metadata.json') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, deps.oauthMetadataJson, 'application/json', 'public, max-age=300', {
          'access-control-allow-origin': '*',
        });
      }

      if (pathname === '/og-image.png' && deps.ogImage) {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, deps.ogImage, 'image/png', 'public, max-age=86400');
      }

      if (pathname === '/styles.css') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, SITE_CSS, 'text/css; charset=utf-8', 'public, max-age=3600');
      }

      if (pathname === '/app.js') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, SITE_JS, 'text/javascript; charset=utf-8', 'public, max-age=3600');
      }

      if (pathname === '/favicon.svg') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, faviconSvg, 'image/svg+xml; charset=utf-8', 'public, max-age=3600');
      }

      if (pathname === '/fonts/literata-latin.woff2') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, deps.fonts.literataNormal, 'font/woff2', 'public, max-age=31536000, immutable');
      }

      if (pathname === '/fonts/literata-latin-italic.woff2') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, deps.fonts.literataItalic, 'font/woff2', 'public, max-age=31536000, immutable');
      }

      if (pathname === '/fonts/figtree-latin.woff2') {
        if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed('GET, HEAD');
        return assetResponse(method, deps.fonts.figtreeNormal, 'font/woff2', 'public, max-age=31536000, immutable');
      }

      const accept = request.headers.get('accept') ?? '';
      if (accept.includes('text/html')) {
        return htmlResponse(method, renderNotFoundPage({ assetVersion, config }), 404, 'no-store', config.robotsNoIndex);
      }
      return new Response(method === 'HEAD' ? null : 'Not found', {
        status: 404,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' },
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'request_error',
          method,
          path: pathname,
          error: error instanceof Error ? error.message : String(error),
        }),
      );
      if (wantsJson(request) || pathname === '/api/waitlist') {
        return jsonResponse({ success: false, error: { message: 'Something went wrong. Please try again.', code: 'INTERNAL_ERROR' } }, 500, config.robotsNoIndex);
      }
      return new Response('Internal server error', {
        status: 500,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'x-content-type-options': 'nosniff' },
      });
    }
  };
}
