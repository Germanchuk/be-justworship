'use strict';

const { ForbiddenError } = require('@strapi/utils').errors;

const { ROLE_POPULATE, roleOf, managesPeople } = require('../utils/roles');

/**
 * Запрошувати й прибирати людей може лідер або адмін (`BAND-31`).
 *
 * Як і `is-band-leader`, очікує `ctx.state.bandId` від `global::has-band-access`.
 */
module.exports = async (ctx, config, { strapi }) => {
  const band = await strapi.entityService.findOne('api::band.band', ctx.state.bandId, { populate: ROLE_POPULATE });

  if (!managesPeople(roleOf(band, ctx.state.user.id))) {
    throw new ForbiddenError('Це може лише лідер або адмін гурту.');
  }

  return true;
};
