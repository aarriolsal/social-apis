// The app's own login. One password, set once with a one-time code printed in the
// server log (so nobody else on the network can claim the app first). Sessions are
// HMAC-signed cookies: HttpOnly (no JS access) and SameSite=Strict (not sent by
// other sites, so no CSRF). Changing the password logs every session out.

import { randomBytes, randomInt, createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { DATA_DIR, privateDir } from '@social-apis/browser';

const COOKIE = 'sa_session';
const SESSION_DAYS = 30;
const MIN_PASSWORD = 10;
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60 * 1000;

type AuthFile = { password_hash: string | null; secret: string; session_version: number };

const authFile = () => join(privateDir(DATA_DIR), 'auth.json');

const load = (): AuthFile => {
  try {
    return JSON.parse(readFileSync(authFile(), 'utf8'));
  } catch {
    const fresh = { password_hash: null, secret: randomBytes(32).toString('hex'), session_version: 1 };
    save(fresh);
    return fresh;
  }
};

const save = (data: AuthFile) => writeFileSync(authFile(), JSON.stringify(data, null, 2), { mode: 0o600 });

let auth = load();

// Until a password exists, setting it needs this code (shown in the server log).
let setupCode: string | null = null;
export const announceSetup = () => {
  if (auth.password_hash) return;
  const part = () => String(randomInt(0, 10_000)).padStart(4, '0');
  setupCode = `${part()}-${part()}`;
  console.log(`\nNo password yet. Open the app and use this setup code: ${setupCode}\n`);
};

const sign = (payload: string) => createHmac('sha256', auth.secret).update(payload).digest('base64url');

const issue = (context: Context) => {
  const expires = Date.now() + SESSION_DAYS * 86_400_000;
  const payload = Buffer.from(JSON.stringify({ exp: expires, v: auth.session_version })).toString('base64url');
  setCookie(context, COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: 'Strict',
    path: '/',
    // Over HTTPS (e.g. behind a proxy) also Secure.
    secure: new URL(context.req.url).protocol === 'https:',
    maxAge: SESSION_DAYS * 86_400,
  });
};

const isAuthenticated = (context: Context) => {
  const value = getCookie(context, COOKIE);
  if (!value || !auth.password_hash) return false;
  const [payload, signature] = value.split('.');
  if (!payload || !signature) return false;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return false;
  try {
    const { exp, v } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return exp > Date.now() && v === auth.session_version;
  } catch {
    return false;
  }
};

// Failed attempts per client address, to stop password guessing.
const failures = new Map<string, { count: number; until: number }>();
// The socket address. x-forwarded-for only counts with TRUST_PROXY=1 (behind a reverse
// proxy): otherwise anyone could send a new one with each attempt to dodge the lock.
const clientOf = (context: Context) =>
  (process.env.TRUST_PROXY === '1' ? context.req.header('x-forwarded-for')?.split(',')[0]?.trim() : undefined) ??
  (context.env as { requestIP?: (req: Request) => { address: string } | null } | undefined)?.requestIP?.(context.req.raw)?.address ??
  'unknown';

const isLocked = (client: string) => (failures.get(client)?.until ?? 0) > Date.now();
const recordFailure = (client: string) => {
  const entry = failures.get(client) ?? { count: 0, until: 0 };
  entry.count += 1;
  if (entry.count >= MAX_FAILURES) {
    entry.until = Date.now() + LOCK_MS;
    entry.count = 0;
  }
  failures.set(client, entry);
};

const passwordError = (password: unknown) =>
  typeof password !== 'string' || password.length < MIN_PASSWORD ? `The password needs at least ${MIN_PASSWORD} characters` : null;

export const authRoutes = new Hono();

authRoutes.get('/me', (context) =>
  context.json({ authenticated: isAuthenticated(context), setup_required: !auth.password_hash }),
);

authRoutes.post('/setup', async (context) => {
  if (auth.password_hash) return context.json({ error: 'Already set up' }, 409);
  const client = clientOf(context);
  if (isLocked(client)) return context.json({ error: 'Too many attempts, try again in 15 minutes' }, 429);
  const { code, password } = await context.req.json().catch(() => ({}));
  if (!setupCode || code !== setupCode) {
    recordFailure(client);
    return context.json({ error: 'Wrong setup code (see the server log)' }, 403);
  }
  const invalid = passwordError(password);
  if (invalid) return context.json({ error: invalid }, 400);
  auth = { ...auth, password_hash: await Bun.password.hash(password, 'argon2id') };
  save(auth);
  setupCode = null;
  issue(context);
  return context.json({ ok: true });
});

authRoutes.post('/login', async (context) => {
  const client = clientOf(context);
  if (isLocked(client)) return context.json({ error: 'Too many attempts, try again in 15 minutes' }, 429);
  const { password } = await context.req.json().catch(() => ({}));
  const valid =
    Boolean(auth.password_hash) && typeof password === 'string' && (await Bun.password.verify(password, auth.password_hash!));
  if (!valid) {
    recordFailure(client);
    return context.json({ error: 'Wrong password' }, 401);
  }
  failures.delete(client);
  issue(context);
  return context.json({ ok: true });
});

authRoutes.post('/logout', (context) => {
  deleteCookie(context, COOKIE, { path: '/' });
  return context.json({ ok: true });
});

// New password; every other session is logged out.
authRoutes.post('/password', async (context) => {
  if (!isAuthenticated(context)) return context.json({ error: 'Login required' }, 401);
  const { current, password } = await context.req.json().catch(() => ({}));
  if (typeof current !== 'string' || !(await Bun.password.verify(current, auth.password_hash!))) {
    return context.json({ error: 'Wrong current password' }, 401);
  }
  const invalid = passwordError(password);
  if (invalid) return context.json({ error: invalid }, 400);
  auth = { ...auth, password_hash: await Bun.password.hash(password, 'argon2id'), session_version: auth.session_version + 1 };
  save(auth);
  issue(context);
  return context.json({ ok: true });
});

// Everything under /api needs a session, except the health check and the login itself.
// Another instance of this app (the Docker one) may read TikTok through this one's
// browser: it sends the token kept in DELEGATE_TOKEN_FILE (readable only by this user).
// Only GET /api/tiktok/* accepts it.
const delegateToken = (() => {
  const file = process.env.DELEGATE_TOKEN_FILE;
  if (!file) return null;
  try {
    const token = readFileSync(file, 'utf8').trim();
    return token.length >= 32 ? Buffer.from(token) : null;
  } catch {
    console.error(`DELEGATE_TOKEN_FILE ${file} could not be read: delegation is off`);
    return null;
  }
})();

const isDelegate = (context: Context, path: string) => {
  const given = context.req.header('x-delegate-token');
  if (!delegateToken || !given || context.req.method !== 'GET' || !path.startsWith('/api/tiktok/')) return false;
  const value = Buffer.from(given);
  return value.length === delegateToken.length && timingSafeEqual(value, delegateToken);
};

export const requireAuth: MiddlewareHandler = async (context, next) => {
  const path = new URL(context.req.url).pathname;
  if (path === '/api/health' || path.startsWith('/api/auth/')) return next();
  if (isDelegate(context, path)) return next();
  // Requests that change something must come from this app's own pages.
  const origin = context.req.header('origin');
  if (context.req.method !== 'GET' && origin && new URL(origin).host !== new URL(context.req.url).host) {
    return context.json({ error: 'Cross-site request refused' }, 403);
  }
  if (!isAuthenticated(context)) return context.json({ error: 'Login required' }, 401);
  return next();
};
