'use strict';

const { createCoreController } = require('@strapi/strapi').factories;
const { parseName, parsePattern, viewOf } = require('../utils/pattern');

const UID = 'api::pattern.pattern';

/** Бібліотека патернів користувача (`PAT-1`). Гурту тут немає: патерни — особисті. */
module.exports = createCoreController(UID, ({ strapi }) => ({
  /** Усі мої патерни, старіші — першими. */
  async myPatterns(ctx) {
    const patterns = await strapi.entityService.findMany(UID, {
      filters: { owner: { id: ctx.state.user.id } },
      sort: { id: 'asc' },
      limit: -1,
    });
    return { data: patterns.map(viewOf) };
  },

  async createPattern(ctx) {
    const { value, error } = parsePattern(ctx.request.body?.data);
    if (error) return ctx.badRequest(error);

    const created = await strapi.entityService.create(UID, {
      data: { ...value, owner: ctx.state.user.id },
    });
    return { data: viewOf(created) };
  },

  async renamePattern(ctx) {
    const { value, error } = parseName(ctx.request.body?.data?.name);
    if (error) return ctx.badRequest(error);

    const updated = await strapi.entityService.update(UID, ctx.state.pattern.id, {
      data: { name: value },
    });
    return { data: viewOf(updated) };
  },

  async deletePattern(ctx) {
    await strapi.entityService.delete(UID, ctx.state.pattern.id);
    return { data: { id: ctx.state.pattern.id } };
  },
}));
