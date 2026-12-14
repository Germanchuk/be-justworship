'use strict';

const { errors } = require('@strapi/utils');
const { isAllowedOrigin } = require('../../../utils/allowed-origins');

const { ApplicationError, UnauthorizedError, ValidationError } = errors;

// Google повернув людину на вхід, якого сервер уже не памʼятає.
const EXPIRED_PAGE = `<!doctype html><html lang="uk"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Just Worship</title></head>
<body style="font-family: sans-serif; padding: 2rem; text-align: center">
<p>Вхід застарів. Поверніться в Just Worship і натисніть «Увійти через Google» ще раз.</p>
</body></html>`;

/**
 * Помилки сервісу з кодом ідуть до PWA в `details.code` (`ACC-29`, `ACC-30`).
 * Завжди ApplicationError (400): ForbiddenError з контролера Strapi замінює
 * голим 403 і губить код.
 */
const fail = (code) => {
  throw new ApplicationError(code, { code });
};

async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    if (!err?.code) throw err;
    return fail(err.code);
  }
}

module.exports = ({ strapi }) => {
  const service = () => strapi.service('api::google-auth.google-auth');
  const body = (ctx) => ctx.request.body ?? {};

  /** Маршрути відкриті (`auth: false`), тож сесію для привʼязки перевіряємо самі. */
  const currentUser = async (ctx) => {
    // `getToken` без заголовка повертає `null`, з хибним токеном — відхилений проміс.
    const payload = await Promise.resolve()
      .then(() => strapi.plugin('users-permissions').service('jwt').getToken(ctx))
      .catch(() => null);
    const user = payload?.id
      ? await strapi.query('plugin::users-permissions.user').findOne({ where: { id: payload.id } })
      : null;
    if (!user) throw new UnauthorizedError('Missing or invalid credentials');
    if (user.blocked) fail('blocked');
    return user;
  };

  return {
    async start(ctx) {
      const { mode } = body(ctx);
      if (mode !== 'login' && mode !== 'link') throw new ValidationError('mode must be "login" or "link"');
      const returnTo = ctx.request.header.origin;
      if (!isAllowedOrigin(returnTo)) throw new ValidationError('unknown origin');
      ctx.body = await run(() => service().start({ mode, returnTo }));
    },

    async callback(ctx) {
      const { state, code, error } = ctx.query;
      const result = await service().finish({ state, code, error });
      if (!result) {
        ctx.type = 'html';
        ctx.body = EXPIRED_PAGE;
        return;
      }
      const params = new URLSearchParams(result.error ? { error: result.error } : { id: result.id, proof: result.proof });
      ctx.redirect(`${result.returnTo}/auth/google?${params}`);
    },

    async claim(ctx) {
      const { id, secret, proof } = body(ctx);
      ctx.body = await run(() => service().claim({ id: String(id), secret: String(secret), proof: String(proof) }));
    },

    async register(ctx) {
      ctx.body = await run(() => service().register({ ticket: body(ctx).ticket }));
    },

    async link(ctx) {
      const user = await currentUser(ctx);
      ctx.body = await run(() => service().link({ ticket: body(ctx).ticket, user }));
    },
  };
};
