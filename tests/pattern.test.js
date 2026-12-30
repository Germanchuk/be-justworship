'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { BARS_MAX, NAME_MAX, parseName, parsePattern, viewOf } = require('../src/api/pattern/utils/pattern');

const note = (over = {}) => ({ time: 0, line: 0, value: 'o', ...over });
const pattern = (over = {}) => ({
  name: 'Бочка 4',
  instrument: 'cajon',
  timeSignature: '4/4',
  bars: [{ notes: [note(), note({ time: 96 })] }],
  ...over,
});

test('патерн: назва без пробілів по краях, зайві поля не проходять', () => {
  const { value } = parsePattern(pattern({ name: '  Бочка 4 ', owner: 7, bars: [{ notes: [note({ extra: 1 })], extra: 1 }] }));
  assert.deepEqual(value, { name: 'Бочка 4', instrument: 'cajon', timeSignature: '4/4', bars: [{ notes: [note()] }] });
});

test('патерн гітари: струни й удари — ті самі ноти, інша лише назва інструмента', () => {
  const guitar = pattern({ instrument: 'guitar', bars: [{ notes: [note({ line: 4 }), note({ time: 96, line: 6 })] }] });
  assert.equal(parsePattern(guitar).value.instrument, 'guitar');
});

test('патерн: порожній такт серед кількох — можна, усі порожні — ні', () => {
  assert.ok(parsePattern(pattern({ bars: [{ notes: [note()] }, { notes: [] }] })).value);
  assert.ok(parsePattern(pattern({ bars: [{ notes: [] }] })).error);
});

test('патерн: негодящі тіла', () => {
  const bad = [
    undefined,
    pattern({ name: ' ' }),
    pattern({ name: 'о'.repeat(NAME_MAX + 1) }),
    pattern({ instrument: 'tuba' }),
    pattern({ timeSignature: 'fourFour' }),
    pattern({ bars: [] }),
    pattern({ bars: Array.from({ length: BARS_MAX + 1 }, () => ({ notes: [note()] })) }),
    pattern({ bars: [[note()]] }),
    pattern({ bars: [{ notes: [note({ time: -1 })] }] }),
    pattern({ bars: [{ notes: [note({ line: 1.5 })] }] }),
    pattern({ bars: [{ notes: [note({ value: 1 })] }] }),
  ];
  for (const body of bad) assert.ok(parsePattern(body).error, JSON.stringify(body));
});

test('перейменування: порожня назва — помилка', () => {
  assert.ok(parseName('').error);
  assert.deepEqual(parseName(' Хет 8 '), { value: 'Хет 8' });
});

test('відповідь не несе власника', () => {
  assert.deepEqual(Object.keys(viewOf({ id: 1, ...pattern(), owner: { id: 7 } })), ['id', 'name', 'instrument', 'timeSignature', 'bars']);
});
