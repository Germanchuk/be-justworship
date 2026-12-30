'use strict';

const { NotFoundError } = require('@strapi/utils').errors;

/** Патерн з адреси має належати тому, хто питає; чужий — наче його немає. */
module.exports = async (ctx, config, { strapi }) => {
  const pattern = await strapi.entityService.findOne('api::pattern.pattern', ctx.params.patternId, {
    populate: { owner: { fields: ['id'] } },
  });

  if (!pattern?.owner || pattern.owner.id !== ctx.state.user.id) {
    throw new NotFoundError('Патерн не знайдено.');
  }

  ctx.state.pattern = pattern;

  return true;
};
