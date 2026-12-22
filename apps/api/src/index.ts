import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from 'hono/bun';
import { AccountError, accountRoutes, closeAllBrowsers } from '@social-apis/browser';
import { InstagramApiError, instagramRoutes } from '@social-apis/instagram';
import { ThreadsApiError, threadsRoutes } from '@social-apis/threads';
import { TikTokApiError, tiktokRoutes } from '@social-apis/tiktok';
import { XApiError, xRoutes } from '@social-apis/x';

const port = +(process.env.PORT ?? 3001);
const isDebug = Boolean(process.env.DEBUG);
// Built frontend (apps/web/dist), served by this same server in production.
const webDist = resolve(process.env.WEB_DIST ?? resolve(import.meta.dir, '../../web/dist'));

const app = new Hono();

// The app has no login: whoever reaches this server can use it. Requests that change
// something (connecting or removing an account) must still come from the app's own pages,
// so another website open in the same browser can't send them.
app.use('/api/*', async (context, next) => {
  const origin = context.req.header('origin');
  if (context.req.method !== 'GET' && origin && new URL(origin).host !== new URL(context.req.url).host) {
    return context.json({ error: 'Cross-site request refused' }, 403);
  }
  return next();
});
app.route('/api/accounts', accountRoutes);

// One router per network: /api/threads/..., /api/instagram/..., /api/x/..., /api/tiktok/...
app.route('/api/threads', threadsRoutes);
app.route('/api/instagram', instagramRoutes);
app.route('/api/x', xRoutes);
app.route('/api/tiktok', tiktokRoutes);

app.get('/api/health', (context) => context.json({ ok: true }));

app.all('/api/*', (context) => context.json({ error: 'Not Found' }, 404));

if (existsSync(webDist)) {
  // Built files have a hash in their name: they never change, so they can be cached for good.
  app.use('/assets/*', async (context, next) => {
    await next();
    if (context.res.ok) context.header('cache-control', 'public, max-age=31536000, immutable');
  });
  // serveStatic resolves `root` from the working directory.
  app.use('/*', serveStatic({ root: relative(process.cwd(), webDist) || '.' }));
  // A missing build file is a 404, not the app: an old page asking for a replaced bundle.
  app.get('/assets/*', (context) => context.text('Not Found', 404));
  // Client-side routes (e.g. /threads/@zuck) all load the SPA. Read on each request and
  // never cached, so a rebuild is picked up without restarting and points to the new bundle.
  const indexPath = resolve(webDist, 'index.html');
  app.get('*', (context) => {
    context.header('cache-control', 'no-cache');
    return context.html(readFileSync(indexPath, 'utf8'));
  });
}

app.notFound((context) => context.json({ error: 'Not Found' }, 404));

app.onError((error, context) => {
  // The network answered, but with an error: the problem is upstream.
  if (error instanceof ThreadsApiError) {
    if (isDebug) console.error(error.message, JSON.stringify(error.details));
    return context.json({ error: 'Upstream request failed', message: error.message }, 502);
  }

  if (error instanceof InstagramApiError) {
    if (isDebug) console.error(error.message);
    // login_required / rate_limited: Instagram is limiting this IP; it passes after a while.
    return error.code === 'login_required' || error.code === 'rate_limited'
      ? context.json({ error: 'Instagram is rate limiting this server, try again later', message: error.message }, 503)
      : context.json({ error: 'Upstream request failed', message: error.message }, 502);
  }

  if (error instanceof XApiError) {
    if (isDebug) console.error(error.message);
    return error.code === 'rate_limited'
      ? context.json({ error: 'X is rate limiting this server, try again later', message: error.message }, 503)
      : context.json({ error: 'Upstream request failed', message: error.message }, 502);
  }

  if (error instanceof TikTokApiError) {
    if (isDebug) console.error(error.message);
    // captcha: TikTok wants a human to solve one; the web explains it.
    if (error.code === 'captcha') {
      if (error.retryAfter) context.header('retry-after', String(error.retryAfter));
      return context.json({ error: 'captcha', message: error.message, retry_after: error.retryAfter }, 503);
    }
    return error.code === 'rate_limited'
      ? context.json({ error: 'TikTok is not answering this server, try again later', message: error.message }, 503)
      : context.json({ error: 'Upstream request failed', message: error.message }, 502);
  }

  if (error instanceof AccountError) {
    // account_required / session_expired: connect the account in the Accounts page.
    return context.json({ error: error.code, message: error.message }, error.code === 'busy' ? 409 : 412);
  }

  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return context.json({ error: 'Upstream request timed out' }, 504);
  }

  console.error(error);
  return context.json({ error: 'Internal Server Error' }, 500);
});

console.log(`API listening on http://localhost:${port}`);

// Headless browsers of the accounts close with the server.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void closeAllBrowsers().finally(() => process.exit(0));
  });
}

export default {
  port,
  // Checking an account or loading its Chrome can take longer than Bun's default 10 s.
  idleTimeout: 120,
  fetch: app.fetch,
};
