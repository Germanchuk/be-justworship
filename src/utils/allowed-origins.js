'use strict';

// Адреси PWA, яким бекенд відповідає (CORS) і куди повертає людину після
// входу через Google. Одне місце, щоб ці два списки не розійшлись.
const ALLOWED = ['https://justworship.uk', 'https://pre.justworship.uk'];

// Машина розробника: localhost і телефон у тій самій Wi-Fi мережі.
const LOCAL = [
  /^http:\/\/localhost:(1337|5173)$/,
  /^http:\/\/192\.168\.\d+\.\d+:5173$/,
  /^http:\/\/10\.\d+\.\d+\.\d+:5173$/,
  /^http:\/\/172\.(1[6-9]|2\d|3[01])\.\d+\.\d+:5173$/,
];

// Вмикається явно: препрод і прод на Railway — сервіси одного середовища, і
// забута змінна має закривати, а не відкривати. У проді її немає (JUS-7).
const localAllowed = () => process.env.ALLOW_LOCAL_ORIGINS === 'true';

const isAllowedOrigin = (origin) =>
  typeof origin === 'string' &&
  (ALLOWED.includes(origin) || (localAllowed() && LOCAL.some((re) => re.test(origin))));

module.exports = { isAllowedOrigin };
