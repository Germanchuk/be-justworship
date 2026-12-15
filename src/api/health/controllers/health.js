'use strict';

// `GET /healthz` — маршрут у `src/index.js`.
// Скільки чекати базу, перш ніж сказати «не живий»: пінгер сам має таймаут.
const DB_TIMEOUT_MS = 5000;

const withTimeout = (promise, ms) =>
  Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms)),
  ]);

module.exports = {
  /** 200 `ok` — Strapi відповідає і база на `select 1`; інакше 503. */
  async check(ctx) {
    ctx.set('Cache-Control', 'no-store');
    ctx.type = 'text/plain';
    try {
      await withTimeout(strapi.db.connection.raw('select 1'), DB_TIMEOUT_MS);
      ctx.status = 200;
      ctx.body = 'ok';
    } catch (err) {
      strapi.log.error(`[healthz] database check failed: ${err?.message ?? err}`);
      ctx.status = 503;
      ctx.body = 'database unavailable';
    }
  },
};
