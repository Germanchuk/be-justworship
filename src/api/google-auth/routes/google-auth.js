'use strict';

// Вхід через Google (ADR-0021). Маршрути відкриті: людина ще не ввійшла, а
// привʼязка (`link`) перевіряє сесію сама — так не треба вмикати дозволи ролям
// в адмінці кожного середовища.
module.exports = {
  routes: [
    { method: 'POST', path: '/google-auth/start', handler: 'google-auth.start', config: { auth: false } },
    { method: 'GET', path: '/google-auth/callback', handler: 'google-auth.callback', config: { auth: false } },
    { method: 'POST', path: '/google-auth/claim', handler: 'google-auth.claim', config: { auth: false } },
    { method: 'POST', path: '/google-auth/register', handler: 'google-auth.register', config: { auth: false } },
    { method: 'POST', path: '/google-auth/link', handler: 'google-auth.link', config: { auth: false } },
  ],
};
