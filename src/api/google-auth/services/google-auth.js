'use strict';

const { sanitize } = require('@strapi/utils');
const { codeError } = require('../../../utils/code-error');
const { freshKey } = require('../../../utils/account-key');
const { emailKey } = require('../../band-invite/utils/invite');
const { createStore } = require('../utils/pending');
const { googleConfig, authUrl, exchangeCode, identityFromIdToken } = require('../utils/google');

const USER = 'plugin::users-permissions.user';
const store = createStore();

/**
 * Вхід через Google (`specs/changes/google-sign-in/`, ADR-0020, ADR-0021).
 *
 * `username` — ключ людини в документах пісні; на екрані — `name` з Google.
 * Старі акаунти лишають колишній нікнейм ключем, нові отримують `u-…`.
 */
module.exports = ({ strapi }) => {
  const users = () => strapi.query(USER);
  const invites = () => strapi.service('api::band-invite.band-invite');

  const config = () => {
    const c = googleConfig();
    if (!c) throw codeError('not-configured');
    return c;
  };

  const output = async (user) => ({
    ...(await sanitize.contentAPI.output(user, strapi.getModel(USER))),
    hasGoogle: Boolean(user.googleSub),
  });

  /** Що акаунт бере з Google: ім'я (`ACC-23`) і підтверджену пошту, за якою його впізнають запрошення. */
  const fromGoogle = (identity, user) => ({
    name: identity.name || user?.name,
    googleEmail: (identity.emailVerified && emailKey(identity.email)) || user?.googleEmail,
  });

  /**
   * Сесія застосунку. З кожним входом оновлюється взяте з Google, а людина
   * займає місця, на які її запросили (`ACC-33`); `invite` — посилання.
   */
  const session = async (user, identity, invite) => {
    if (user.blocked) throw codeError('blocked');
    await users().update({ where: { id: user.id }, data: fromGoogle(identity, user) });
    const joined = await invites().absorb(user, await invites().matching({ token: invite, identity }));
    const fresh = await users().findOne({ where: { id: user.id } });
    return {
      jwt: strapi.plugin('users-permissions').service('jwt').issue({ id: fresh.id }),
      user: await output(fresh),
      // Гурт, у який щойно потрапили, — застосунок відкриє його одразу (`BAND-54`).
      joinedBandId: joined[0] ?? null,
    };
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

    /**
     * «Я тут уперше» (`ACC-24`): новий акаунт без пароля. Запрошений отримує
     * ключ свого запрошення — примітки, лишені йому до реєстрації, вже його
     * (`ACC-33`, ADR-0052).
     */
    async register({ ticket, invite }) {
      const identity = store.takeTicket(ticket);
      const existing = await users().findOne({ where: { googleSub: identity.sub } });
      if (existing) return session(existing, identity, invite);
      if (!identity.email) throw codeError('no-email');

      const advanced = await strapi.store({ type: 'plugin', name: 'users-permissions', key: 'advanced' }).get();
      const role = await strapi
        .query('plugin::users-permissions.role')
        .findOne({ where: { type: advanced.default_role } });

      return strapi.db.transaction(async () => {
        const [invited] = await invites().matching({ token: invite, identity });
        const user = await users().create({
          data: {
            ...fromGoogle(identity),
            username: invited?.key ?? (await freshKey(strapi)),
            email: identity.email,
            googleSub: identity.sub,
            provider: 'google',
            confirmed: true,
            blocked: false,
            role: role.id,
          },
        });
        return session(user, identity, invite);
      });
    },

    /** Привʼязка Google до акаунта, у який людина вже ввійшла (`ACC-24`, `ACC-25`). */
    async link({ ticket, user }) {
      const identity = store.takeTicket(ticket);
      const owner = await users().findOne({ where: { googleSub: identity.sub } });
      if (owner && owner.id !== user.id) throw codeError('linked-elsewhere');
      if (user.googleSub && user.googleSub !== identity.sub) throw codeError('already-linked');
      await users().update({ where: { id: user.id }, data: { googleSub: identity.sub, ...fromGoogle(identity, user) } });
      await invites().absorb(user, await invites().matching({ identity }));
      return { user: await output(await users().findOne({ where: { id: user.id } })) };
    },
  };
};
