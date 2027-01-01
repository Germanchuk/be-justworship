'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createStore, MAX_TRIES } = require('../src/api/google-auth/utils/pending');
const { authUrl, identityFromIdToken } = require('../src/api/google-auth/utils/google');

const CLIENT = 'client-1.apps.googleusercontent.com';
const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const idToken = (claims) => `${encode({ alg: 'RS256' })}.${encode(claims)}.signature`;
const claims = (over = {}) => ({
  iss: 'https://accounts.google.com',
  aud: CLIENT,
  sub: '1234567890',
  exp: Math.floor(Date.now() / 1000) + 300,
  nonce: 'n-1',
  name: 'Herman German',
  email: 'Herman@Example.com',
  ...over,
});
const codeOf = (fn) => {
  try {
    fn();
  } catch (err) {
    return err.code;
  }
  return null;
};

test('ID-токен: особа з sub, ім’ям і поштою в нижньому регістрі', () => {
  assert.deepEqual(identityFromIdToken(idToken(claims()), { clientId: CLIENT, nonce: 'n-1' }), {
    sub: '1234567890',
    name: 'Herman German',
    email: 'herman@example.com',
    emailVerified: false,
  });
});

test('ID-токен: пошта підтверджена лише тоді, коли так каже Google', () => {
  const verified = (over) => identityFromIdToken(idToken(claims(over)), { clientId: CLIENT, nonce: 'n-1' }).emailVerified;
  assert.equal(verified({ email_verified: true }), true);
  assert.equal(verified({ email_verified: false }), false);
  assert.equal(verified({ email_verified: 'yes' }), false);
});

test('ID-токен: без name — given_name', () => {
  const identity = identityFromIdToken(idToken(claims({ name: undefined, given_name: 'Herman' })), { clientId: CLIENT, nonce: 'n-1' });
  assert.equal(identity.name, 'Herman');
});

test('ID-токен: чужий aud, issuer, прострочений чи з іншим nonce — відмова', () => {
  const check = (over, nonce = 'n-1') => () => identityFromIdToken(idToken(claims(over)), { clientId: CLIENT, nonce });
  assert.throws(check({ aud: 'other' }), /aud/);
  assert.throws(check({ iss: 'https://evil.example' }), /iss/);
  assert.throws(check({ exp: Math.floor(Date.now() / 1000) - 1 }), /exp/);
  assert.throws(check({}, 'n-2'), /nonce/);
  assert.throws(check({ sub: '' }), /sub/);
  assert.throws(() => identityFromIdToken('garbage', { clientId: CLIENT, nonce: 'n-1' }));
});

test('адреса Google: code flow, state, nonce, вибір акаунта', () => {
  const url = new URL(authUrl({ clientId: CLIENT, redirectUri: 'https://be.example/cb' }, { state: 's', nonce: 'n' }));
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  const p = Object.fromEntries(url.searchParams);
  assert.deepEqual(p, {
    client_id: CLIENT,
    redirect_uri: 'https://be.example/cb',
    response_type: 'code',
    scope: 'openid email profile',
    state: 's',
    nonce: 'n',
    prompt: 'select_account',
  });
});

test('вхід: забирає той, хто почав (secret), з кодом від Google (proof), один раз', () => {
  const store = createStore();
  const { id, secret } = store.begin({ mode: 'login', returnTo: 'https://pwa' });
  assert.equal(codeOf(() => store.claim({ id, secret, proof: '000000' })), 'not-ready');

  const proof = store.settle(id, { sub: 's' });
  assert.match(proof, /^\d{6}$/);
  assert.equal(codeOf(() => store.claim({ id, secret: 'wrong', proof })), 'expired');
  assert.deepEqual(store.claim({ id, secret, proof }), { mode: 'login', identity: { sub: 's' } });
  assert.equal(codeOf(() => store.claim({ id, secret, proof })), 'expired');
});

test(`вхід: після ${MAX_TRIES} хибних кодів не приймає й правильний`, () => {
  const store = createStore();
  const { id, secret } = store.begin({ mode: 'login', returnTo: 'https://pwa' });
  const proof = store.settle(id, { sub: 's' });
  const wrong = proof === '000000' ? '111111' : '000000';
  for (let i = 0; i < MAX_TRIES; i++) assert.equal(codeOf(() => store.claim({ id, secret, proof: wrong })), 'bad-proof');
  assert.equal(codeOf(() => store.claim({ id, secret, proof })), 'expired');
});

test('вхід і квиток застарівають', () => {
  let now = 0;
  const store = createStore({ now: () => now });
  const { id, secret } = store.begin({ mode: 'link', returnTo: 'https://pwa' });
  const proof = store.settle(id, { sub: 's' });
  const ticket = store.issueTicket({ sub: 's' });
  now = 11 * 60 * 1000;
  assert.equal(store.peek(id), null);
  assert.equal(codeOf(() => store.claim({ id, secret, proof })), 'expired');
  assert.deepEqual(store.takeTicket(ticket), { sub: 's' });
  assert.equal(codeOf(() => store.takeTicket(ticket)), 'expired');
});

test('забагато незавершених входів — busy', () => {
  const store = createStore();
  assert.equal(
    codeOf(() => {
      for (;;) store.begin({ mode: 'login', returnTo: 'https://pwa' });
    }),
    'busy',
  );
});
