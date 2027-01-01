'use strict';

/**
 * band controller
 */

const { createCoreController } = require('@strapi/strapi').factories;
const { BAND_ROLES, ROLE_POPULATE, roleOf, canRemove } = require('../utils/roles');
const { fail } = require('../../../utils/code-error');
const {
  ACTIVE_BAND_FILTER,
  findActiveBandsOf,
} = require('../utils/soft-delete');

const NAME_MAX_LENGTH = 60;

const bandWithPeople = (strapi, bandId) =>
  strapi.entityService.findOne('api::band.band', bandId, {
    populate: { users: { fields: ['id'] }, ...ROLE_POPULATE },
  });

/**
 * Людини більше немає в гурті: ні в складі, ні серед адмінів чи гостей, ні
 * хостом звуку. Примітки, адресовані їй, у піснях лишаються (`NOTE-40`).
 * `leader` — новий лідер; іншої ролі він не має.
 */
const dropMember = (strapi, band, userId, leader) =>
  strapi.entityService.update('api::band.band', band.id, {
    data: {
      users: { disconnect: [userId] },
      admins: { disconnect: [userId, leader].filter(Boolean) },
      guests: { disconnect: [userId, leader].filter(Boolean) },
      ...(band.audioHostUserId === userId && { audioHostUserId: null }),
      ...(leader && { leader }),
    },
  });

module.exports = createCoreController('api::band.band', ({ strapi }) => ({
  // Пошук гуртів (екран «Приєднатись до гурту»). Перекриваємо core-find лише
  // заради одного: видалені гурти не мають знаходитись.
  async find(ctx) {
    ctx.query.filters = { ...(ctx.query.filters || {}), ...ACTIVE_BAND_FILTER };

    return super.find(ctx);
  },

  // Для користувача це «видалити гурт», у базі — архівація: проставляємо
  // `deletedAt`, і гурт зникає звідусіль (див. `utils/soft-delete.js`). Пісні,
  // списки й collab-стан не чіпаємо — саме це робить видалення оборотним.
  // Відновлення поки лише руками: очистити `deletedAt`.
  async archiveBand(ctx) {
    const updated = await strapi.entityService.update(
      'api::band.band',
      ctx.state.bandId,
      { data: { deletedAt: new Date() } }
    );

    return { data: { id: updated.id, deletedAt: updated.deletedAt } };
  },

  // Створення гурту. Автор одразу стає і учасником (`users` — це склад, з
  // якого читають усі перевірки доступу), і лідером гурту.
  async createBand(ctx) {
    const userId = ctx.state.user.id;
    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const name = typeof body.name === 'string' ? body.name.trim() : '';

    if (!name) {
      return ctx.badRequest('Вкажіть назву гурту.');
    }
    if (name.length > NAME_MAX_LENGTH) {
      return ctx.badRequest(`Назва гурту — не довша за ${NAME_MAX_LENGTH} символів.`);
    }

    const band = await strapi.entityService.create('api::band.band', {
      data: { name, users: [userId], leader: userId },
    });

    // Фронту досить id та назви: далі він перечитує /users/me й іде в гурт.
    return { data: { id: band.id, name: band.name, role: BAND_ROLES.LEADER } };
  },

  // Головний екран — усі гурти юзера з коротким прев'ю, щоб список читався
  // як список чатів: свіжіша активність вгорі, під назвою — останнє служіння.
  async myBands(ctx) {
    const bands = await findActiveBandsOf(strapi, ctx.state.user.id);

    const data = await Promise.all(
      bands.map(async (band) => {
        const [songsCount, listsCount, lastLists] = await Promise.all([
          strapi.entityService.count('api::song.song', {
            filters: { owner: band.id },
          }),
          strapi.entityService.count('api::list.list', {
            filters: { band: band.id },
          }),
          strapi.entityService.findMany('api::list.list', {
            filters: { band: band.id },
            sort: { date: 'desc' },
            fields: ['id', 'date'],
            limit: 1,
          }),
        ]);

        const lastList = lastLists?.[0]
          ? { id: lastLists[0].id, date: lastLists[0].date }
          : null;

        return { id: band.id, name: band.name, songsCount, listsCount, lastList };
      })
    );

    // Гурти без служінь падають у кінець, решта — за датою останнього служіння.
    data.sort((a, b) => {
      const aDate = a.lastList?.date ?? '';
      const bDate = b.lastList?.date ?? '';
      if (aDate === bDate) return (a.name ?? '').localeCompare(b.name ?? '');
      return bDate.localeCompare(aDate);
    });

    return { data };
  },

  // Призначає (або знімає, userId=null) хоста звуку гурту — акаунт, чий
  // пристрій грає фон на всіх (планшет за пультом). Це durable-пам'ять
  // призначення; чи хост зараз онлайн — вирішує awareness band-кімнати.
  async setAudioHost(ctx) {
    const bandId = ctx.state.bandId;
    const body = ctx.request.body?.data ?? ctx.request.body ?? {};
    const userId = body.userId ?? null;

    if (userId != null) {
      const band = await strapi.entityService.findOne('api::band.band', bandId, {
        populate: { users: { fields: ['id'] } },
      });
      const isMember = (band?.users ?? []).some((user) => user.id === Number(userId));
      if (!isMember) {
        return ctx.badRequest('audioHost must be a member of the band');
      }
    }

    const updated = await strapi.entityService.update('api::band.band', bandId, {
      data: { audioHostUserId: userId == null ? null : Number(userId) },
    });

    return { data: { id: updated.id, audioHostUserId: updated.audioHostUserId ?? null } };
  },

  // Склад гурту — id, ключ, ім'я і роль. Потрібен фронту, щоб дати вибір,
  // чиї примітки я зараз бачу й редагую, і показати ім'я замість ключа.
  // Свідомо не віддаємо нічого зайвого: примітки адресуються по `username`
  // (ключ, ADR-0020), на екрані — `name` з Google. `formerKeys` — ключі, під
  // якими людині лишали примітки, поки вона була запрошеною (ADR-0052).
  //
  // Запрошені — теж у складі (`invited`), бо їм уже адресують примітки. `id` у
  // них відʼємний: серед користувачів такого немає, тож стара PWA, що не знає
  // про запрошених, не зробить хостом звуку когось іншого.
  async bandMembers(ctx) {
    const band = await strapi.entityService.findOne(
      'api::band.band',
      ctx.state.bandId,
      { populate: { users: { fields: ['id', 'username', 'name', 'formerKeys'] }, ...ROLE_POPULATE } }
    );
    const invites = await strapi.service('api::band-invite.band-invite').pendingOf(ctx.state.bandId);

    const label = (member) => member.name || member.username || '';
    const members = [
      ...(band?.users ?? []).map(({ id, username, name, formerKeys }) => ({
        id,
        username,
        name: name ?? null,
        role: roleOf(band, id),
        ...(formerKeys?.length && { formerKeys }),
      })),
      ...invites.map(({ id, key, name }) => ({
        id: -id,
        username: key,
        name,
        role: BAND_ROLES.MEMBER,
        invited: true,
      })),
    ].sort((a, b) => label(a).localeCompare(label(b)));

    return { data: members };
  },

  // Лідер чи адмін прибирає людину з гурту (`BAND-56`). Лідера не прибирає
  // ніхто, адміна — лише лідер; себе не прибирають, а виходять.
  async removeMember(ctx) {
    const userId = Number(ctx.params.userId);
    const band = await bandWithPeople(strapi, ctx.state.bandId);

    if (!band.users.some((user) => user.id === userId)) return fail('not-member');
    if (userId === ctx.state.user.id) return fail('leave-instead');
    if (!canRemove(roleOf(band, ctx.state.user.id), roleOf(band, userId))) return fail('leader-only');

    await dropMember(strapi, band, userId);
    return { data: { id: userId } };
  },

  // Лідер призначає чи знімає адміна (`BAND-63`). Гість, ставши адміном, уже не
  // гість: роль у людини одна (`BAND-27`).
  async setAdmin(ctx) {
    const userId = Number(ctx.params.userId);
    const admin = ctx.request.body?.data?.admin === true;
    const band = await bandWithPeople(strapi, ctx.state.bandId);

    if (!band.users.some((user) => user.id === userId)) return fail('not-member');
    if (roleOf(band, userId) === BAND_ROLES.LEADER) return fail('leader-only');

    await strapi.entityService.update('api::band.band', band.id, {
      data: admin
        ? { admins: { connect: [userId] }, guests: { disconnect: [userId] } }
        : { admins: { disconnect: [userId] } },
    });
    return { data: { id: userId, admin } };
  },

  // Вийти самому (`BAND-57`). Лідер називає наступного: гурт без лідера не міг
  // би ні запрошувати, ні видалитись. Останній учасник не виходить — гурт
  // лишився б нічий.
  async leaveBand(ctx) {
    const me = ctx.state.user.id;
    const band = await bandWithPeople(strapi, ctx.state.bandId);

    if (band.users.length < 2) return fail('last-member');

    let leader;
    if (roleOf(band, me) === BAND_ROLES.LEADER) {
      leader = Number(ctx.request.body?.data?.newLeaderId);
      if (leader === me || !band.users.some((user) => user.id === leader)) return fail('need-leader');
    }

    await dropMember(strapi, band, me, leader);
    return { data: { id: band.id } };
  },
}));
