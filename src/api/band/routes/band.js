'use strict';

const { createCoreRouter } = require('@strapi/strapi').factories;

// Базові маршрути Strapi не питають, чи людина в гурті, і віддавали б чужі гурти
// кожному, хто ввійшов (JUS-3). Лишається один, і той закритий — чому він
// взагалі є, пояснює `is-closed`. Робочі маршрути — у `1-custom.js`.
module.exports = createCoreRouter('api::band.band', {
  only: ['find'],
  config: { find: { policies: ['global::is-closed'] } },
});
