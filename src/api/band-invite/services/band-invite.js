'use strict';

const crypto = require('crypto');

const { codeError } = require('../../../utils/code-error');
const { freshKey } = require('../../../utils/account-key');
const { emailKey, parseInvite } = require('../utils/invite');

const INVITE = 'api::band-invite.band-invite';
const BAND = 'api::band.band';
const USER = 'plugin::users-permissions.user';

/**
 * Запрошені в гурт (ADR-0052). Запрошення — це місце в складі, яке ще ніхто не
 * зайняв: у нього вже є ключ майбутнього акаунта, тож примітки в піснях
 * адресуються йому ще до реєстрації. Зайняти місце можна двома шляхами:
 * за особистим посиланням (`token`) чи ввійшовши з тією поштою Google, яку
 * вказав лідер.
 *
 * Доступу запрошення не дає: усі перевірки читають `band.users`, а там
 * людина з'являється лише в `absorb`.
 */
module.exports = ({ strapi }) => {
  const invites = () => strapi.query(INVITE);
  const users = () => strapi.query(USER);

  /** Запрошення живого гурту: видалений гурт нікого не чекає (`BAND-36`). */
  const live = (where) => ({ where: { ...where, band: { deletedAt: { $null: true } } }, populate: { band: true } });

  const isMember = async (bandId, userId) =>
    Boolean(await strapi.query(BAND).findOne({ where: { id: bandId, users: { id: userId } }, select: ['id'] }));

  const addToBand = (bandId, userId) =>
    strapi.entityService.update(BAND, bandId, { data: { users: { connect: [userId] } } });

  /**
   * Акаунт за поштою. Пошта Google відома — вірять лише їй; `email` решти
   * ніхто не перевіряв, тож лідер підтверджує людину за іменем (`BAND-53`).
   * Решта — ті, хто не входив відтоді, як пошту Google запам'ятовують: їх
   * небагато й дедалі менше, а записана в них пошта як є, з крапками.
   */
  const accountOf = async (email) =>
    (await users().findOne({ where: { googleEmail: email } })) ??
    (await users().findMany({ where: { googleEmail: { $null: true } } })).find((user) => emailKey(user.email) === email);

  const viewOf = ({ id, name, email, token }) => ({ id, name, email: email ?? null, token });

  return {
    /** Запрошені гурту — для складу. */
    pendingOf: (bandId) => invites().findMany({ where: { band: { id: bandId } }, orderBy: { id: 'asc' } }),

    /** Те саме з посиланнями — лише для лідера й адмінів (`BAND-52`). */
    async list(bandId) {
      return (await this.pendingOf(bandId)).map(viewOf);
    },

    /**
     * Запросити. Пошта вже має акаунт — `{ account }`, а з `addExisting` людина
     * одразу в складі; інакше — нове запрошення.
     */
    async create({ bandId, body }) {
      const { value, error } = parseInvite(body);
      if (error) throw codeError(error);

      if (value.email) {
        const account = await accountOf(value.email);
        if (account) {
          if (await isMember(bandId, account.id)) throw codeError('already-member');
          if (body.addExisting !== true) return { account: { username: account.username, name: account.name ?? null } };
          await addToBand(bandId, account.id);
          return { added: true };
        }
        if (await invites().findOne({ where: { band: { id: bandId }, email: value.email } })) throw codeError('already-invited');
      }

      const invite = await strapi.entityService.create(INVITE, {
        data: { ...value, band: bandId, key: await freshKey(strapi), token: crypto.randomBytes(24).toString('base64url') },
      });
      return { invite: viewOf(invite) };
    },

    async cancel({ bandId, inviteId }) {
      const invite = await invites().findOne({ where: { id: inviteId, band: { id: bandId } } });
      if (!invite) throw codeError('invite-expired');
      await invites().delete({ where: { id: invite.id } });
    },

    /** Запрошення за посиланням; `null` — використане, скасоване чи гурт видалено. */
    byToken: (token) => (typeof token === 'string' && token ? invites().findOne(live({ token })) : null),

    /**
     * Запрошення, які займає ця Google-особа: за посиланням (воно перше — його
     * ключ стане ключем нового акаунта) і за поштою, яку підтвердив Google.
     */
    async matching({ token, identity }) {
      const byLink = await this.byToken(token);
      const email = identity.emailVerified ? emailKey(identity.email) : null;
      const byEmail = email ? await invites().findMany(live({ email })) : [];
      return [...(byLink ? [byLink] : []), ...byEmail.filter((i) => i.id !== byLink?.id)];
    },

    /**
     * Людина займає місця запрошених: вона в складі цих гуртів, а ключі, під
     * якими їй лишали примітки, стають її колишніми ключами. Запрошення
     * зникають — посилання одноразове (`BAND-52`). Повертає id гуртів.
     */
    async absorb(user, found) {
      const keys = [];
      const bandIds = [];
      for (const invite of found) {
        if (!(await invites().delete({ where: { id: invite.id } }))) continue;
        if (invite.key !== user.username) keys.push(invite.key);
        await addToBand(invite.band.id, user.id);
        bandIds.push(invite.band.id);
      }
      if (keys.length) {
        await users().update({ where: { id: user.id }, data: { formerKeys: [...(user.formerKeys ?? []), ...keys] } });
      }
      return bandIds;
    },

    /** «Приєднатися» з наявного акаунта (`BAND-54`). */
    async accept({ token, user }) {
      const invite = await this.byToken(token);
      if (!invite) throw codeError('invite-expired');
      if (await isMember(invite.band.id, user.id)) throw codeError('already-member');
      const [bandId] = await strapi.db.transaction(() => this.absorb(user, [invite]));
      if (!bandId) throw codeError('invite-expired');
      return { bandId };
    },
  };
};
