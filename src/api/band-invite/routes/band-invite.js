'use strict';

// Стандартних CRUD-маршрутів немає свідомо: вони віддавали б чужі посилання.
const manager = ['global::is-authenticated', 'global::has-band-access', 'api::band.is-band-manager'];

module.exports = {
  routes: [
    { method: 'GET', path: '/bands/:bandId/invites', handler: 'band-invite.listInvites', config: { policies: manager } },
    { method: 'POST', path: '/bands/:bandId/invites', handler: 'band-invite.createInvite', config: { policies: manager } },
    { method: 'DELETE', path: '/bands/:bandId/invites/:inviteId', handler: 'band-invite.cancelInvite', config: { policies: manager } },
    // Сторінку запрошення бачать ще до входу.
    { method: 'GET', path: '/invites/:token', handler: 'band-invite.showInvite', config: { auth: false } },
    { method: 'POST', path: '/invites/:token/accept', handler: 'band-invite.acceptInvite', config: { policies: ['global::is-authenticated'] } },
  ],
};
