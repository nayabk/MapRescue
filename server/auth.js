import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  db,
  sanitizeUser,
  upsertGoogleUser,
  canManageRescue,
  isProtectedAdmin,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Load .env file if present (zero dependencies)
function loadDotEnv() {
  const envPath = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

export const SESSION_COOKIE = 'beaconsar_session';
export const SEARCHER_COOKIE = 'beaconsar_searcher_id';
const OAUTH_STATE_COOKIE = 'beaconsar_oauth_state';
const SESSION_TTL_DAYS = 30;

function hashToken(raw) {
  return crypto.createHash('sha256').update(String(raw)).digest('hex');
}

export function ensureClientTokenHash(req, res) {
  if (req.clientTokenHash) return req.clientTokenHash;
  const raw = crypto.randomBytes(24).toString('hex');
  setCookie(res, SEARCHER_COOKIE, raw, {
    maxAgeSec: 365 * 24 * 60 * 60,
    httpOnly: true,
    sameSite: 'Lax',
  });
  req.clientTokenHash = hashToken(raw);
  return req.clientTokenHash;
}

export function isGoogleOAuthConfigured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function isDevAuthEnabled() {
  if (process.env.ALLOW_DEV_GOOGLE_LOGIN === 'false') return false;
  if (isGoogleOAuthConfigured() && process.env.ALLOW_DEV_GOOGLE_LOGIN !== 'true') return false;
  return process.env.NODE_ENV !== 'production';
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  const parts = String(cookieHeader).split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function setCookie(res, name, value, { maxAgeSec, httpOnly = true, sameSite = 'Lax', path: cookiePath = '/' } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, `Path=${cookiePath}`, `SameSite=${sameSite}`];
  if (httpOnly) parts.push('HttpOnly');
  if (typeof maxAgeSec === 'number') parts.push(`Max-Age=${maxAgeSec}`);
  if (process.env.NODE_ENV === 'production') parts.push('Secure');
  const existing = res.getHeader('Set-Cookie');
  const next = parts.join('; ');
  if (!existing) {
    res.setHeader('Set-Cookie', next);
  } else if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing, next]);
  } else {
    res.setHeader('Set-Cookie', [String(existing), next]);
  }
}

export function createSession(userId, res) {
  const token = crypto.randomBytes(32).toString('hex');
  const maxAgeSec = SESSION_TTL_DAYS * 24 * 60 * 60;
  const expiresAt = new Date(Date.now() + maxAgeSec * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    Number(userId),
    expiresAt
  );
  setCookie(res, SESSION_COOKIE, token, { maxAgeSec, httpOnly: true, sameSite: 'Lax' });
  return token;
}

export function clearSession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const token = cookies[SESSION_COOKIE];
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
  setCookie(res, SESSION_COOKIE, '', { maxAgeSec: 0, httpOnly: true, sameSite: 'Lax' });
}

export function invalidateUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(Number(userId));
}

// Middleware: attach req.user if valid, non-banned session cookie exists, plus req.clientTokenHash
export function attachAuth(req, res, next) {
  req.user = null;
  req.authBanned = false;

  const cookies = parseCookies(req.headers.cookie);
  req.clientTokenHash = cookies[SEARCHER_COOKIE] ? hashToken(cookies[SEARCHER_COOKIE]) : '';
  const token = cookies[SESSION_COOKIE];
  if (!token) return next();

  const row = db
    .prepare(
      `SELECT s.token, s.expires_at, u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token);

  if (!row) {
    setCookie(res, SESSION_COOKIE, '', { maxAgeSec: 0 });
    return next();
  }

  if (new Date(row.expires_at).getTime() <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    setCookie(res, SESSION_COOKIE, '', { maxAgeSec: 0 });
    return next();
  }

  if (row.is_banned && !isProtectedAdmin(row.email)) {
    invalidateUserSessions(row.id);
    setCookie(res, SESSION_COOKIE, '', { maxAgeSec: 0 });
    req.authBanned = true;
    return next();
  }

  req.user = row;
  next();
}

export function requireAuth(req, res, next) {
  if (req.authBanned) {
    return res.status(403).json({ error: 'Your account has been banned by an administrator.' });
  }
  if (!req.user) {
    return res.status(401).json({ error: 'Google sign-in is required for this action.' });
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Administrator Google sign-in is required.' });
  }
  if (req.user.global_role !== 'admin') {
    return res.status(403).json({ error: 'Administrator access required.' });
  }
  next();
}

export function requireRescueManager(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Sign in with Google as an Administrator or Rescue Organizer.' });
  }
  const rescue = db.prepare('SELECT * FROM rescues WHERE slug = ?').get(req.params.slug);
  if (!rescue) {
    return res.status(404).json({ error: 'Rescue operation not found.' });
  }
  if (!canManageRescue(req.user, rescue.id)) {
    return res.status(403).json({
      error: 'Only an Administrator or a Rescue Organizer for this rescue can perform this action.',
    });
  }
  req.rescue = rescue;
  next();
}

function getCallbackUrl(req) {
  const base =
    process.env.APP_BASE_URL?.replace(/\/+$/, '') || `${req.protocol}://${req.get('host')}`;
  return `${base}/api/auth/google/callback`;
}

export function registerAuthRoutes(app) {
  // Current session & auth config status
  app.get('/api/auth/me', (req, res) => {
    const organizerRescueIds = req.user
      ? db
          .prepare('SELECT rescue_id FROM rescue_organizers WHERE user_id = ?')
          .all(req.user.id)
          .map((r) => r.rescue_id)
      : [];

    res.json({
      user: sanitizeUser(req.user),
      organizer_rescue_ids: organizerRescueIds,
      google_oauth_configured: isGoogleOAuthConfigured(),
      dev_auth_enabled: isDevAuthEnabled(),
      banned: Boolean(req.authBanned),
    });
  });

  // Start real Google OAuth 2.0 flow
  app.get('/api/auth/google', (req, res) => {
    if (!isGoogleOAuthConfigured()) {
      return res.status(503).json({
        error:
          'Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.',
      });
    }

    const returnTo =
      typeof req.query.returnTo === 'string' && req.query.returnTo.startsWith('/')
        ? req.query.returnTo
        : '/';
    const nonce = crypto.randomBytes(16).toString('hex');
    const statePayload = Buffer.from(JSON.stringify({ nonce, returnTo })).toString('base64url');
    setCookie(res, OAUTH_STATE_COOKIE, nonce, { maxAgeSec: 600, httpOnly: true, sameSite: 'Lax' });

    const params = new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID,
      redirect_uri: getCallbackUrl(req),
      response_type: 'code',
      scope: 'openid email profile',
      access_type: 'online',
      prompt: 'select_account',
      state: statePayload,
    });

    res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
  });

  // Google OAuth 2.0 callback
  app.get('/api/auth/google/callback', async (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const expectedNonce = cookies[OAUTH_STATE_COOKIE];
    setCookie(res, OAUTH_STATE_COOKIE, '', { maxAgeSec: 0 });

    const { code, state, error: oauthError } = req.query;
    let returnTo = '/';
    let parsedNonce = '';

    if (typeof state === 'string') {
      try {
        const parsed = JSON.parse(Buffer.from(state, 'base64url').toString('utf8'));
        parsedNonce = parsed.nonce || '';
        if (typeof parsed.returnTo === 'string' && parsed.returnTo.startsWith('/')) {
          returnTo = parsed.returnTo;
        }
      } catch {
        // ignore invalid state
      }
    }

    if (oauthError) {
      return res.redirect(`${returnTo}?auth_error=${encodeURIComponent(String(oauthError))}`);
    }
    if (!code || !expectedNonce || parsedNonce !== expectedNonce) {
      return res.redirect(`${returnTo}?auth_error=invalid_oauth_state`);
    }

    try {
      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code: String(code),
          client_id: process.env.GOOGLE_CLIENT_ID,
          client_secret: process.env.GOOGLE_CLIENT_SECRET,
          redirect_uri: getCallbackUrl(req),
          grant_type: 'authorization_code',
        }),
      });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || 'Google token exchange failed');
      }

      const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      const profile = await userInfoRes.json();
      if (!userInfoRes.ok || !profile.email) {
        throw new Error('Could not retrieve Google account email');
      }

      const { user, banned } = upsertGoogleUser({
        googleSub: profile.sub,
        email: profile.email,
        name: profile.name || profile.given_name || '',
        avatarUrl: profile.picture || '',
      });

      if (banned) {
        return res.redirect(`${returnTo}?auth_error=banned`);
      }

      createSession(user.id, res);
      res.redirect(returnTo);
    } catch (err) {
      res.redirect(`${returnTo}?auth_error=${encodeURIComponent(err.message)}`);
    }
  });

  // Local Dev Google Account Sign-In (active only when live Google OAuth keys aren't set yet)
  app.post('/api/auth/dev-google', (req, res) => {
    if (!isDevAuthEnabled()) {
      return res.status(403).json({
        error: 'Local dev sign-in is disabled because live Google OAuth is configured.',
      });
    }

    const email = String(req.body?.email || '').trim().toLowerCase();
    const name = String(req.body?.name || '').trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid Google email address.' });
    }

    const { user, banned } = upsertGoogleUser({
      email,
      name,
      avatarUrl: '',
    });

    if (banned) {
      return res.status(403).json({
        error: 'This account has been banned by an administrator and cannot sign in.',
      });
    }

    createSession(user.id, res);
    const organizerRescueIds = db
      .prepare('SELECT rescue_id FROM rescue_organizers WHERE user_id = ?')
      .all(user.id)
      .map((r) => r.rescue_id);

    res.json({
      user: sanitizeUser(user),
      organizer_rescue_ids: organizerRescueIds,
    });
  });

  // Sign out
  app.post('/api/auth/logout', (req, res) => {
    clearSession(req, res);
    res.json({ ok: true });
  });
}
