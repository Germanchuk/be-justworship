'use strict';

const crypto = require('crypto');

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';

/**
 * Ключ нового акаунта (ADR-0020): `u-` + 10 символів [a-z0-9]. Запрошений
 * тримає свій ключ ще до реєстрації (ADR-0052), тож зайняте — і в запрошень.
 */
async function freshKey(strapi) {
  for (;;) {
    const key = `u-${Array.from(crypto.randomBytes(10), (b) => ALPHABET[b % ALPHABET.length]).join('')}`;
    const [user, invite] = await Promise.all([
      strapi.query('plugin::users-permissions.user').findOne({ where: { username: key } }),
      strapi.query('api::band-invite.band-invite').findOne({ where: { key } }),
    ]);
    if (!user && !invite) return key;
  }
}

module.exports = { freshKey };
