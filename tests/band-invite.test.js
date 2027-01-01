'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { emailKey, parseInvite } = require('../src/api/band-invite/utils/invite');

test('пошта без @ — Gmail (BAND-51)', () => {
  assert.equal(emailKey('ivan'), 'ivan@gmail.com');
  assert.equal(emailKey(' Ivan.Petrenko '), 'ivanpetrenko@gmail.com');
});

test('Gmail: крапки, + і googlemail — та сама скринька', () => {
  for (const same of ['i.v.an@gmail.com', 'ivan+band@gmail.com', 'IVAN@googlemail.com']) {
    assert.equal(emailKey(same), 'ivan@gmail.com');
  }
});

test('інша пошта — як є, лише малими', () => {
  assert.equal(emailKey('Ivan.P+x@Church.org.ua'), 'ivan.p+x@church.org.ua');
});

test('не пошта — null', () => {
  for (const bad of ['', '   ', null, undefined, 'a b', 'a@b', 'a@b@c.com', '@gmail.com', 'ivan@', '...', '+x', 'ivan@gmail.com,']) {
    assert.equal(emailKey(bad), null, String(bad));
  }
});

test('запрошення: імʼя, пошта чи обидва; без імені — те, що до @ (BAND-50)', () => {
  assert.deepEqual(parseInvite({ name: ' Іван ', email: 'i.van' }), { value: { name: 'Іван', email: 'ivan@gmail.com' } });
  assert.deepEqual(parseInvite({ name: 'Іван' }), { value: { name: 'Іван', email: null } });
  assert.deepEqual(parseInvite({ email: 'Ivan.P@gmail.com' }), { value: { name: 'Ivan.P', email: 'ivanp@gmail.com' } });
});

test('запрошення: порожнє, хибна пошта, задовге імʼя', () => {
  assert.equal(parseInvite({}).error, 'empty');
  assert.equal(parseInvite({ name: '  ' }).error, 'empty');
  assert.equal(parseInvite({ name: 'Іван', email: 'не пошта' }).error, 'bad-email');
  assert.equal(parseInvite({ name: 'І'.repeat(61) }).error, 'long-name');
});
