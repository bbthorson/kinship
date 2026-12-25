import page from './index.html';
import metadata from './oauth-client-metadata.json';

// Kept in the script instead of static assets, whose upload can't pass a proxy that sets its own credentials.
const FILES = {
  '/': ['text/html; charset=utf-8', page],
  '/oauth-client-metadata.json': ['application/json', JSON.stringify(metadata)],
};

export default {
  fetch(request) {
    const file = FILES[new URL(request.url).pathname];
    if (!file) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
    const [type, body] = file;
    return new Response(request.method === 'HEAD' ? null : body, {
      headers: { 'content-type': type, 'cache-control': 'public, max-age=300', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' },
    });
  },
};
