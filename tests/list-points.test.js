'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { listFields, songIdsOf } = require('../src/api/list/utils/points');

const song = (value) => ({ __component: 'list.song-point', song: value });
const note = { __component: 'list.note-point', text: 'молитва' };

test('id пісень з пунктів: примітки минаються, реприза — один раз', () => {
  assert.deepEqual(songIdsOf([song(5), note, song('7'), song(5), song(null)]), [5, 7]);
  assert.deepEqual(songIdsOf(undefined), []);
});

test('посилання не самим id перевірити неможливо (JUS-3)', () => {
  assert.equal(songIdsOf([song(5), song({ connect: [9] })]), null);
  assert.equal(songIdsOf([song({ id: 9 })]), null);
  assert.equal(songIdsOf([song('щось')]), null);
});

test('гурт списку з тіла запиту не береться (JUS-3)', () => {
  assert.deepEqual(listFields({ date: '2027-01-03', points: [], band: 9, songs: [1] }), { date: '2027-01-03', points: [] });
  assert.deepEqual(listFields(undefined), {});
});
