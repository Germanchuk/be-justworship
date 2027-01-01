'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { roleOf, managesPeople, canRemove } = require('../src/api/band/utils/roles');

const band = { leader: { id: 1 }, admins: [{ id: 2 }, { id: 3 }], guests: [{ id: 4 }] };

test('роль виводиться зі звʼязків гурту; id рядком — теж', () => {
  assert.deepEqual([1, '2', 3, 4, 5].map((id) => roleOf(band, id)), ['leader', 'admin', 'admin', 'guest', 'member']);
  assert.equal(roleOf({}, 1), 'member');
});

test('складом керують лідер і адмін (BAND-31)', () => {
  assert.deepEqual(['leader', 'admin', 'member', 'guest'].map(managesPeople), [true, true, false, false]);
});

test('лідера не прибирає ніхто, адміна — лише лідер (BAND-56)', () => {
  const all = ['leader', 'admin', 'member', 'guest'];
  const can = (role) => all.filter((target) => canRemove(role, target));
  assert.deepEqual(can('leader'), ['admin', 'member', 'guest']);
  assert.deepEqual(can('admin'), ['member', 'guest']);
  assert.deepEqual(can('member'), []);
  assert.deepEqual(can('guest'), []);
});
