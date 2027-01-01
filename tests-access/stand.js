'use strict';

/**
 * Стенд тестів доступу (JUS-27): справжня Strapi на ПОРОЖНІЙ тимчасовій базі в
 * локальному Postgres (`make up`). База створюється перед тестами й зникає
 * після них; реальних даних у ній немає.
 *
 * Усі змінні задаємо самі й до запуску Strapi: `.env` сервісу веде на препрод,
 * а dotenv уже задане не перезаписує.
 */
const { randomBytes } = require('node:crypto');
const path = require('node:path');
const { Client } = require('pg');

const secret = () => randomBytes(16).toString('hex');
const LOCAL_DB = { host: '127.0.0.1', port: 5433, user: 'justworship', password: 'justworship' };
const COLLAB_TOKEN = secret();

async function admin(sql) {
  const client = new Client({ ...LOCAL_DB, database: 'postgres' });
  await client.connect();
  try {
    await client.query(sql);
  } finally {
    await client.end();
  }
}

async function startStand() {
  const database = `jw_access_test_${process.pid}_${Date.now()}`;
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_CLIENT: 'postgres',
    DATABASE_HOST: LOCAL_DB.host,
    DATABASE_PORT: String(LOCAL_DB.port),
    DATABASE_NAME: database,
    DATABASE_USERNAME: LOCAL_DB.user,
    DATABASE_PASSWORD: LOCAL_DB.password,
    DATABASE_SSL: 'false',
    APP_KEYS: `${secret()},${secret()}`,
    JWT_SECRET: secret(),
    ADMIN_JWT_SECRET: secret(),
    API_TOKEN_SALT: secret(),
    TRANSFER_TOKEN_SALT: secret(),
    COLLAB_SERVICE_TOKEN: COLLAB_TOKEN,
    GOOGLE_CLIENT_ID: '',
    GOOGLE_CLIENT_SECRET: '',
    STRAPI_TELEMETRY_DISABLED: 'true',
  });

  await admin(`CREATE DATABASE ${database}`);
  const drop = () => admin(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);

  let strapi;
  try {
    strapi = await require('@strapi/strapi')({ appDir: path.join(__dirname, '..') }).load();
    const connected = await strapi.db.connection.raw('select current_database() as name');
    if (connected.rows[0].name !== database) throw new Error('Strapi підключилась не до тимчасової бази');
    strapi.log.level = 'error'; // інакше кожен запит тоне в debug-рядках
    strapi.server.mount();
    await new Promise((resolve) => strapi.server.httpServer.listen(0, '127.0.0.1', resolve));
  } catch (err) {
    await strapi?.destroy().catch(() => {});
    await drop();
    throw err;
  }

  const base = `http://127.0.0.1:${strapi.server.httpServer.address().port}/api`;

  /** Запит до API: від імені юзера, від collab або ні від кого. */
  async function call(who, method, url, data) {
    const response = await fetch(base + url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(who === 'collab' && { 'X-Collab-Token': COLLAB_TOKEN }),
        ...(who?.id && {
          Authorization: `Bearer ${strapi.plugin('users-permissions').service('jwt').issue({ id: who.id })}`,
        }),
      },
      body: data === undefined ? undefined : JSON.stringify({ data }),
    });
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // 404 і 405 неіснуючого маршруту — не JSON
    }
    return { status: response.status, text, json };
  }

  const stop = async () => {
    await strapi.destroy();
    await drop();
  };

  return { strapi, call, stop };
}

module.exports = { startStand };
