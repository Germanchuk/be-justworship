'use strict';

/**
 * Google OAuth: Authorization Code з обміном коду на сервері (ADR-0021).
 * Сторонніх бібліотек не треба — два HTTPS-запити й розбір ID-токена.
 */
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

/** Налаштування з env; `null` — вхід через Google не налаштований. */
function googleConfig(env = process.env) {
  const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret, GOOGLE_REDIRECT_URI: redirectUri } = env;
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

function authUrl({ clientId, redirectUri }, { state, nonce }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    nonce,
    prompt: 'select_account',
  });
  return `${AUTH_URL}?${params}`;
}

async function exchangeCode({ clientId, clientSecret, redirectUri }, code) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new Error(`token exchange: HTTP ${res.status}`);
  const { id_token: idToken } = await res.json();
  if (!idToken) throw new Error('token exchange: no id_token');
  return idToken;
}

/**
 * Особа з ID-токена. Токен прийшов прямо від Google по HTTPS у відповідь на
 * запит з нашим секретом, тож підпис не перевіряємо — так радить сам Google
 * для цього потоку. Перевіряємо, кому, ким і коли він виданий.
 */
function identityFromIdToken(idToken, { clientId, nonce, now = Date.now() }) {
  const payload = JSON.parse(Buffer.from(String(idToken).split('.')[1] ?? '', 'base64url').toString('utf8'));
  const audience = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!audience.includes(clientId)) throw new Error('id_token: aud');
  if (!ISSUERS.includes(payload.iss)) throw new Error('id_token: iss');
  if (!(payload.exp * 1000 > now)) throw new Error('id_token: exp');
  if (payload.nonce !== nonce) throw new Error('id_token: nonce');
  if (typeof payload.sub !== 'string' || !payload.sub) throw new Error('id_token: sub');
  return {
    sub: payload.sub,
    name: String(payload.name || payload.given_name || '').trim(),
    email: String(payload.email || '').toLowerCase(),
    emailVerified: payload.email_verified === true,
  };
}

module.exports = { googleConfig, authUrl, exchangeCode, identityFromIdToken };
