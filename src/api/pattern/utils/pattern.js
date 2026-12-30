'use strict';

/**
 * Патерн — такти, які користувач зберіг у свою бібліотеку (`PAT-1`). Сервер
 * тримає їх, але не тлумачить: що значить лінія й значення ноти, знає
 * редактор інструмента в застосунку. Тут — лише форма й межі.
 *
 *   bars: [{ notes: [{ time, line, value }] }]   time — тік від початку такту
 */

/** Новий інструмент — новий рядок тут і правило в застосунку (`Patterns/domain/instruments.ts`). */
const INSTRUMENTS = ['cajon', 'guitar'];
const NAME_MAX = 40;
const BARS_MAX = 16;
const NOTES_MAX = 512;

const isInt = (value, max) => Number.isInteger(value) && value >= 0 && value <= max;
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

const isNote = (note) =>
  isObject(note) &&
  isInt(note.time, 10000) &&
  isInt(note.line, 127) &&
  typeof note.value === 'string' &&
  note.value.length > 0 &&
  note.value.length <= 16;

const isBar = (bar) =>
  isObject(bar) && Array.isArray(bar.notes) && bar.notes.length <= NOTES_MAX && bar.notes.every(isNote);

/** Назва без пробілів по краях; не годиться — `{ error }`. */
function parseName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) return { error: 'Назвіть патерн.' };
  if (name.length > NAME_MAX) return { error: `Назва патерна — не довша за ${NAME_MAX} символів.` };
  return { value: name };
}

/** Новий патерн з тіла запиту — лише відомі поля; не годиться — `{ error }`. */
function parsePattern(body) {
  const { instrument, timeSignature, bars } = body ?? {};
  const name = parseName(body?.name);
  if (name.error) return name;
  if (!INSTRUMENTS.includes(instrument)) return { error: 'Невідомий інструмент патерна.' };
  if (typeof timeSignature !== 'string' || !/^\d{1,2}\/\d{1,2}$/.test(timeSignature)) return { error: 'Невідомий розмір патерна.' };
  if (!Array.isArray(bars) || bars.length === 0 || bars.length > BARS_MAX) return { error: `Патерн — від 1 до ${BARS_MAX} тактів.` };
  if (!bars.every(isBar)) return { error: 'Такти патерна записані неправильно.' };
  if (bars.every((bar) => bar.notes.length === 0)) return { error: 'Патерн порожній.' };
  return {
    value: {
      name: name.value,
      instrument,
      timeSignature,
      bars: bars.map((bar) => ({ notes: bar.notes.map(({ time, line, value }) => ({ time, line, value })) })),
    },
  };
}

/** Що віддаємо клієнтові: власника у відповіді немає. */
const viewOf = ({ id, name, instrument, timeSignature, bars }) => ({ id, name, instrument, timeSignature, bars });

module.exports = { INSTRUMENTS, NAME_MAX, BARS_MAX, parseName, parsePattern, viewOf };
