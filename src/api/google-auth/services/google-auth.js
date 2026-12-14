'use strict';

const crypto = require('crypto');
const { sanitize } = require('@strapi/utils');
const { createStore, codeError } = require('../utils/pending');
const { googleConfig, authUrl, exchangeCode, identityFromIdToken } = require('../utils/google');

const USER = 'plugin::users-permissions.user';
const KEY_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const store = createStore();

/**
 * Вхід через Google (`specs/changes/google-sign-in/`, ADR-0020, ADR-0021).
 *
 * `username` — ключ людини в документах пісні; на екрані — `name` з Google.
 * Старі акаунти лишають колишній нікнейм ключем, нові отримують `u-…`.
 */
module.exports = ({ strapi }) => {
  const users = () => strapi.query(USER);

  const config = () => {
    const c = googleConfig();
    if (!c) throw codeError('not-configured');
    return c;
  };

  const output = async (user) => ({
    ...(await sanitize.contentAPI.output(user, strapi.getModel(USER))),
    hasGoogle: Boolean(user.googleSub),
  });

  /** Сесія застосунку; ім'я з Google оновлюється з кожним входом (`ACC-23`). */
  const session = async (user, identity) => {
    if (user.blocked) throw codeError('blocked');
    const fresh = identity.name && identity.name !== user.name
      ? await users().update({ where: { id: user.id }, data: { name: identity.name } })
      : user;
    return {
      jwt: strapi.plugin('users-permissions').service('jwt').issue({ id: fresh.id }),
      user: await output(fresh),
    };
  };

  /** Ключ нового акаунта: `u-` + 10 символів [a-z0-9]. */
  const freshKey = async () => {
    for (;;) {
      const key = `u-${Array.from(crypto.randomBytes(10), (b) => KEY_ALPHABET[b % KEY_ALPHABET.length]).join('')}`;
      if (!(await users().findOne({ where: { username: key } }))) return key;
    }
  };

  return {
    start({ mode, returnTo }) {
      const c = config();
      const { id, secret, nonce } = store.begin({ mode, returnTo });
      return { id, secret, url: authUrl(c, { state: id, nonce }) };
    },

    /** Google повернув людину. `null` — вхід невідомий чи застарів. */
    async finish({ state, code, error }) {
      const entry = store.peek(state);
      if (!entry) return null;
      if (error || !code) return { returnTo: entry.returnTo, error: 'cancelled' };
      try {
        const c = config();
        const identity = identityFromIdToken(await exchangeCode(c, code), { clientId: c.clientId, nonce: entry.nonce });
        return { returnTo: entry.returnTo, id: state, proof: store.settle(state, identity) };
      } catch (err) {
        strapi.log.warn(`[google-auth] callback failed: ${err.message}`);
        return { returnTo: entry.returnTo, error: 'failed' };
      }
    },

    /** Відомий Google-акаунт при вході — сесія; решта — квиток на наступний крок. */
    async claim({ id, secret, proof }) {
      const { mode, identity } = store.claim({ id, secret, proof });
      if (mode === 'login') {
        const user = await users().findOne({ where: { googleSub: identity.sub } });
        if (user) return session(user, identity);
      }
      return { ticket: store.issueTicket(identity), name: identity.name };
    },

    /** «Я тут уперше» (`ACC-24`): новий акаунт без пароля. */
    async register({ ticket }) {
      const identity = store.takeTicket(ticket);
      const existing = await users().findOne({ where: { googleSub: identity.sub } });
      if (existing) return session(existing, identity);
      if (!identity.email) throw codeError('no-email');

      const advanced = await strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' }).get();
      const role = await strapi
        .query('plugin::users-permissions.role')
        .findOne({ where: { type: advanced.default_role } });

      const user = await users().create({
        data: {
          username: await freshKey(),
          email: identity.email,
          name: identity.name,
          googleSub: identity.sub,
          provider: 'google',
          confirmed: true,
          blocked: false,
          role: role.id,
        },
      });
      return session(user, identity);
    },

    /** Привʼязка Google до акаунта, у який людина вже ввійшла (`ACC-24`, `ACC-25`). */
    async link({ ticket, user }) {
      const identity = store.takeTicket(ticket);
      const owner = await users().findOne({ where: { googleSub: identity.sub } });
      if (owner && owner.id !== user.id) throw codeError('linked-elsewhere');
      if (user.googleSub && user.googleSub !== identity.sub) throw codeError('already-linked');
      const updated = await users().update({
        where: { id: user.id },
        data: { googleSub: identity.sub, name: identity.name || user.name },
      });
      return { user: await output(updated) };
    },
  };
};
