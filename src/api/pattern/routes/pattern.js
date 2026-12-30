'use strict';

// Стандартних CRUD-маршрутів немає свідомо: вони віддавали б чужі патерни.
const mine = ['global::is-authenticated'];
const owned = [...mine, 'api::pattern.is-pattern-owner'];

module.exports = {
  routes: [
    { method: 'GET', path: '/patterns', handler: 'pattern.myPatterns', config: { policies: mine } },
    { method: 'POST', path: '/patterns', handler: 'pattern.createPattern', config: { policies: mine } },
    { method: 'PUT', path: '/patterns/:patternId', handler: 'pattern.renamePattern', config: { policies: owned } },
    { method: 'DELETE', path: '/patterns/:patternId', handler: 'pattern.deletePattern', config: { policies: owned } },
  ],
};
