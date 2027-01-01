'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { isAllowedOrigin } = require('../src/utils/allowed-origins');

const SITES = ['https://justworship.uk', 'https://pre.justworship.uk'];
const LOCAL = [
  'http://localhost:1337',
  'http://localhost:5173',
  'http://192.168.2.90:5173',
  'http://10.0.0.7:5173',
  'http://172.16.0.1:5173',
];
const FOREIGN = [undefined, '', 'https://evil.example', 'https://justworship.uk.evil.example', 'http://172.32.0.1:5173', 'http://localhost:5173.evil.example'];

function withFlag(value, fn) {
  const before = process.env.ALLOW_LOCAL_ORIGINS;
  if (value === undefined) delete process.env.ALLOW_LOCAL_ORIGINS;
  else process.env.ALLOW_LOCAL_ORIGINS = value;
  try {
    fn();
  } finally {
    if (before === undefined) delete process.env.ALLOW_LOCAL_ORIGINS;
    else process.env.ALLOW_LOCAL_ORIGINS = before;
  }
}

const allowed = (origins) => origins.filter(isAllowedOrigin);

test('без змінної localhost і локальна мережа закриті, сайти відкриті (JUS-7)', () => {
  for (const flag of [undefined, '', 'false']) {
    withFlag(flag, () => assert.deepEqual(allowed([...SITES, ...LOCAL, ...FOREIGN]), SITES));
  }
});

test('ALLOW_LOCAL_ORIGINS=true відкриває машину розробника, чужих — ні', () => {
  withFlag('true', () => assert.deepEqual(allowed([...SITES, ...LOCAL, ...FOREIGN]), [...SITES, ...LOCAL]));
});
