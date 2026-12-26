import { describe, expect, it } from 'vitest';
import { createSiteHandler } from './app';
import metadata from './oauth-client-metadata.json';
import { WAITLIST_SUCCESS_MESSAGE } from './pages';
import { MemoryWaitlistStore } from './waitlist';

const oauthMetadataRaw = JSON.stringify(metadata);

function makeSite(nowMs = 1_766_754_000_000) {
  const waitlist = new MemoryWaitlistStore();
  const handle = createSiteHandler({
    waitlist,
    oauthMetadataJson: oauthMetadataRaw,
    fonts: {
      literataNormal: new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x01]),
      literataItalic: new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x02]),
      figtreeNormal: new Uint8Array([0x77, 0x4f, 0x46, 0x32, 0x03]),
    },
    assetVersion: 'test',
    now: () => nowMs,
  });
  return { handle, waitlist };
}

describe('kinship-site', () => {
  it('serves the landing page with brand copy, research figures, botanical SVGs, and noindex', async () => {
    const { handle } = makeSite();
    const res = await handle(new Request('https://kinship.voxpop.audio/'));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/html');
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    expect(res.headers.get('content-security-policy')).toContain("style-src 'self'");
    expect(res.headers.get('content-security-policy')).not.toContain('unsafe-inline');

    const html = await res.text();
    expect(html).toContain('<meta name="robots" content="noindex">');
    expect(html).toContain('Friendship, studied and put into practice');
    expect(html).toContain('Plate 1.');
    expect(html).toContain('data-callout="a"');
    expect(html).toContain('data-callout="b"');
    expect(html).toContain('data-callout="c"');
    expect(html).toContain('data-callout="d"');
    expect(html).toContain('50% higher odds of survival for people with stronger relationships');
    expect(html).toContain('Closeness comes in layers');
    expect(html).toContain('Even close friendships fade without contact');
    expect(html).toContain('Talked lately');
    expect(html).toContain('A while ago');
    expect(html).toContain('Long quiet');
    expect(html).toContain('We hold back, and it&#39;s more welcome than we think'.replace('&#39;', "'"));
    expect(html).toContain('28% sent it');
    expect(html).toContain('37% sent it');
    expect(html).toContain("A contacts app you're meant to put down");
    expect(html).toContain("What the research doesn't settle");
    expect(html).toContain('Your contacts, closer.');
    expect(html).toContain('https://github.com/bbthorson/kinship');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('action="/api/waitlist"');
    expect(html).toContain('https://doi.org/10.1371/journal.pmed.1000316');
    expect(html).toContain('https://doi.org/10.1098/rspb.2004.2970');
    expect(html).toContain('https://doi.org/10.1007/s12110-015-9242-7');
    expect(html).toContain('https://doi.org/10.1038/s44271-024-00075-8');
    expect(html).toContain('https://doi.org/10.1037/pspi0000402');
    expect(html).toContain('https://doi.org/10.1098/rsbl.2021.0158');
    // Ensure no inline style attributes violate style-src 'self'.
    expect(html).not.toContain(' style="');
    // Voice check: no unbuilt Spaces claims or forbidden CRM jargon.
    expect(html.toLowerCase()).not.toContain('crm');
    expect(html.toLowerCase()).not.toContain('engagement');
    expect(html.toLowerCase()).not.toContain('relationship management');
  });

  it('serves /privacy with noindex and plain-language data handling notes', async () => {
    const { handle } = makeSite();
    const res = await handle(new Request('https://kinship.voxpop.audio/privacy'));
    expect(res.status).toBe(200);
    expect(res.headers.get('x-robots-tag')).toBe('noindex');
    const html = await res.text();
    expect(html).toContain('SQLCipher');
    expect(html).toContain('XChaCha20-Poly1305');
    expect(html).toContain('app.bsky.contact.getMatches');
    expect(html).toContain('Cloudflare D1');
  });

  it('preserves /oauth-client-metadata.json with CORS and HEAD/405 behavior', async () => {
    const { handle } = makeSite();
    const getRes = await handle(new Request('https://kinship.voxpop.audio/oauth-client-metadata.json'));
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get('content-type')).toBe('application/json');
    expect(getRes.headers.get('access-control-allow-origin')).toBe('*');
    expect(await getRes.text()).toBe(oauthMetadataRaw);

    const headRes = await handle(new Request('https://kinship.voxpop.audio/oauth-client-metadata.json', { method: 'HEAD' }));
    expect(headRes.status).toBe(200);
    expect(await headRes.text()).toBe('');

    const postRes = await handle(new Request('https://kinship.voxpop.audio/oauth-client-metadata.json', { method: 'POST' }));
    expect(postRes.status).toBe(405);
    expect(postRes.headers.get('allow')).toBe('GET, HEAD');
  });

  it('serves stylesheets, scripts, favicon, and immutable variable fonts', async () => {
    const { handle } = makeSite();

    const css = await handle(new Request('https://kinship.voxpop.audio/styles.css'));
    expect(css.status).toBe(200);
    expect(css.headers.get('content-type')).toContain('text/css');

    const js = await handle(new Request('https://kinship.voxpop.audio/app.js'));
    expect(js.status).toBe(200);
    expect(js.headers.get('content-type')).toContain('text/javascript');

    const fav = await handle(new Request('https://kinship.voxpop.audio/favicon.svg'));
    expect(fav.status).toBe(200);
    expect(fav.headers.get('content-type')).toContain('image/svg+xml');
    expect(await fav.text()).toContain('<ellipse');

    for (const fontPath of ['/fonts/literata-latin.woff2', '/fonts/literata-latin-italic.woff2', '/fonts/figtree-latin.woff2']) {
      const f = await handle(new Request(`https://kinship.voxpop.audio${fontPath}`));
      expect(f.status).toBe(200);
      expect(f.headers.get('content-type')).toBe('font/woff2');
      expect(f.headers.get('cache-control')).toContain('immutable');
    }
  });

  it('stores normalized emails via JSON waitlist API and handles duplicates identically', async () => {
    const { handle, waitlist } = makeSite(12345);
    const first = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: '  Alex@Example.COM ' }),
      }),
    );
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ success: true, data: { message: WAITLIST_SUCCESS_MESSAGE } });
    expect(waitlist.getAll()).toEqual([{ email: 'Alex@Example.COM', emailNormalized: 'alex@example.com', createdAt: 12345 }]);

    const dup = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: 'alex@example.com' }),
      }),
    );
    expect(dup.status).toBe(200);
    expect(await dup.json()).toEqual({ success: true, data: { message: WAITLIST_SUCCESS_MESSAGE } });
    expect(waitlist.getAll()).toHaveLength(1);
  });

  it('handles honeypot, invalid input, form posts, cross-site rejections, oversized payloads, and 405', async () => {
    const { handle, waitlist } = makeSite();

    const honey = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: 'bot@example.com', website: 'https://spam.invalid' }),
      }),
    );
    expect(honey.status).toBe(200);
    expect(waitlist.getAll()).toHaveLength(0);

    const invalid = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: 'not-an-email' }),
      }),
    );
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toEqual({
      success: false,
      error: { message: 'Enter a valid email address.', code: 'INVALID_EMAIL' },
    });

    const formPost = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: 'email=sam%40example.com&website=',
      }),
    );
    expect(formPost.status).toBe(303);
    expect(formPost.headers.get('location')).toBe('/?joined=1#waitlist');
    expect(waitlist.getAll()).toHaveLength(1);

    const joinedPage = await handle(new Request('https://kinship.voxpop.audio/?joined=1'));
    expect(joinedPage.headers.get('cache-control')).toBe('no-store');
    expect(await joinedPage.text()).toContain(WAITLIST_SUCCESS_MESSAGE.replaceAll("'", '&#39;'));

    const crossSite = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' },
        body: JSON.stringify({ email: 'evil@example.com' }),
      }),
    );
    expect(crossSite.status).toBe(403);

    const tooBig = await handle(
      new Request('https://kinship.voxpop.audio/api/waitlist', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ email: 'a@b.co', website: 'x'.repeat(5000) }),
      }),
    );
    expect(tooBig.status).toBe(413);

    const wrongMethod = await handle(new Request('https://kinship.voxpop.audio/api/waitlist', { method: 'GET' }));
    expect(wrongMethod.status).toBe(405);
    expect(wrongMethod.headers.get('allow')).toBe('POST');
  });

  it('returns 404 HTML for browser requests and plain text otherwise', async () => {
    const { handle } = makeSite();
    const html404 = await handle(new Request('https://kinship.voxpop.audio/missing', { headers: { accept: 'text/html' } }));
    expect(html404.status).toBe(404);
    expect(html404.headers.get('content-type')).toContain('text/html');
    expect(await html404.text()).toContain('Page not found');

    const txt404 = await handle(new Request('https://kinship.voxpop.audio/missing'));
    expect(txt404.status).toBe(404);
    expect(txt404.headers.get('content-type')).toContain('text/plain');
  });
});
