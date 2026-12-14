'use strict';

// Адреси PWA, яким бекенд відповідає (CORS) і куди повертає людину після
// входу через Google. Одне місце, щоб ці два списки не розійшлись.
const ALLOWED = [
  'http://localhost:1337',
  'http://localhost:5173',
  'https://justworship.uk',
  'https://pre.justworship.uk',
];

const LAN = [
  /^http:\/\/192\.168\.\d+\.\d+:5173$/,
  /^http:\/\/10\.\d+\.\d+\.\d+:5173$/,
  /^http:\/\/172\.(1[6-9]|2\d|3[01])\.\d+\.\d+:5173$/,
];

const isAllowedOrigin = (origin) =>
  typeof origin === 'string' && (ALLOWED.includes(origin) || LAN.some((re) => re.test(origin)));

module.exports = { isAllowedOrigin };
