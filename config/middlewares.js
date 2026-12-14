const { isAllowedOrigin } = require('../src/utils/allowed-origins');

module.exports = [
  'strapi::logger',
  'strapi::errors',
  'strapi::security',
  'strapi::poweredBy',
  'strapi::query',
  'strapi::body',
  'strapi::session',
  'strapi::favicon',
  'strapi::public',
  {
    name: 'strapi::cors',
    config: {
      enabled: true,
      headers: '*',
      // NOTE: must return a string (Strapi's CORS wrapper calls
       // `.split(',')` on whatever this function returns — returning
       // `false` triggers `TypeError: originList.split is not a function`).
       // Empty string === disallowed (browser rejects empty
       // Access-Control-Allow-Origin).
      origin: (ctx) => {
        const requestOrigin = ctx.request.header.origin;
        return isAllowedOrigin(requestOrigin) ? requestOrigin : '';
      },
    }
  },
];
