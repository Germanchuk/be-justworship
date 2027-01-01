'use strict';

const { run, fail } = require('../../../utils/code-error');

module.exports = ({ strapi }) => {
  const service = () => strapi.service('api::band-invite.band-invite');

  return {
    async listInvites(ctx) {
      return { data: await service().list(ctx.state.bandId) };
    },

    async createInvite(ctx) {
      return { data: await run(() => service().create({ bandId: ctx.state.bandId, body: ctx.request.body?.data ?? {} })) };
    },

    async cancelInvite(ctx) {
      const inviteId = Number(ctx.params.inviteId);
      await run(() => service().cancel({ bandId: ctx.state.bandId, inviteId }));
      return { data: { id: inviteId } };
    },

    /** Сторінка запрошення, ще до входу (`BAND-54`): лише куди і як кого кличуть. */
    async showInvite(ctx) {
      const invite = await service().byToken(ctx.params.token);
      if (!invite) return fail('invite-expired');
      return { data: { name: invite.name, band: { id: invite.band.id, name: invite.band.name } } };
    },

    async acceptInvite(ctx) {
      return { data: await run(() => service().accept({ token: ctx.params.token, user: ctx.state.user })) };
    },
  };
};
