import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { Hono } from 'hono';
import { serveStatic } from 'hono/bun';
import { ThreadsApiError, threadsRoutes } from '@social-apis/threads';

const port = +(process.env.PORT ?? 3001);
const isDebug = Boolean(process.env.DEBUG);
// Built frontend (apps/web/dist), served by this same server in production.
const webDist = resolve(process.env.WEB_DIST ?? resolve(import.meta.dir, '../../web/dist'));

const app = new Hono();

// One router per network: /api/threads/..., later /api/instagram/..., /api/twitter/...
app.route('/api/threads', threadsRoutes);

app.get('/api/health', (context) => context.json({ ok: true }));

app.all('/api/*', (context) => context.json({ error: 'Not Found' }, 404));

if (existsSync(webDist)) {
  // serveStatic resolves `root` from the working directory.
  app.use('/*', serveStatic({ root: relative(process.cwd(), webDist) || '.' }));
  // Client-side routes (e.g. /threads/@zuck) all load the SPA.
  const indexHtml = readFileSync(resolve(webDist, 'index.html'), 'utf8');
  app.get('*', (context) => context.html(indexHtml));
}

app.notFound((context) => context.json({ error: 'Not Found' }, 404));

app.onError((error, context) => {
  // The network answered, but with an error: the problem is upstream.
  if (error instanceof ThreadsApiError) {
    if (isDebug) console.error(error.message, JSON.stringify(error.details));
    return context.json({ error: 'Upstream request failed', message: error.message }, 502);
  }

  console.error(error);
  return context.json({ error: 'Internal Server Error' }, 500);
});

console.log(`API listening on http://localhost:${port}`);

export default {
  port,
  fetch: app.fetch,
};
