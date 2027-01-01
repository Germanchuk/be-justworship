'use strict';

const { ForbiddenError } = require('@strapi/utils').errors;

const { ROLE_POPULATE, roleOf, BAND_ROLES } = require('../utils/roles');

/**
 * Дії лише для лідера: видалити гурт (`BAND-32`), призначити чи зняти адміна
 * (`BAND-63`). Людей запрошує й прибирає ще й адмін — `is-band-manager`.
 *
 * Очікує `ctx.state.bandId` від `global::has-band-access` — тобто те, що юзер
 * узагалі учасник цього гурту, вже перевірено вище.
 *
 * У гурті без лідера (заведеному до появи ролей) цього не може НІХТО: `roleOf`
 * поверне для всіх `member`. Лідера таким гуртам проставляє
 * `scripts/backfill-band-leaders.js`.
 */
module.exports = async (ctx, config, { strapi }) => {
  const band = await strapi.entityService.findOne(
    'api::band.band',
    ctx.state.bandId,
    { populate: ROLE_POPULATE }
  );

  if (roleOf(band, ctx.state.user.id) !== BAND_ROLES.LEADER) {
    throw new ForbiddenError('Це може лише лідер гурту.');
  }

  return true;
};
