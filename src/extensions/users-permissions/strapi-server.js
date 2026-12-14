const { ApplicationError } = require("@strapi/utils").errors;
const { findActiveBandIdsOf } = require("../../api/band/utils/soft-delete");

module.exports = (plugin) => {
    // Акаунт, привʼязаний до Google, паролем більше не входить (`ACC-26`).
    // Перевіряємо після звичайного входу: так «привʼязаний» видно лише тому,
    // хто вже знає правильний пароль.
    const originalCallback = plugin.controllers.auth.callback;

    plugin.controllers.auth.callback = async (ctx) => {
      await originalCallback.call(plugin.controllers.auth, ctx);

      const id = ctx.body?.user?.id;
      if ((ctx.params.provider || "local") !== "local" || !id) return;

      const user = await strapi
        .query("plugin::users-permissions.user")
        .findOne({ where: { id }, select: ["id", "googleSub"] });
      if (user?.googleSub) {
        // Не ForbiddenError: Strapi замінює її голим 403 і губить код.
        ctx.body = undefined;
        throw new ApplicationError("google-only", { code: "google-only" });
      }
    };

    // `/users/me?populate=bands` — це те, з чого фронт будує список гуртів і
    // чим гейтить band-роути. Видалений гурт має зникнути і звідси, інакше
    // застосунок далі пускав би в нього (сервер уже відмовляє, але виглядало б
    // це як зламаний екран, а не як видалений гурт).
    const originalMe = plugin.controllers.user.me;

    plugin.controllers.user.me = async (ctx) => {
      await originalMe(ctx);

      // Екран «Привʼяжіть Google» (`ACC-25`); сам `googleSub` приватний.
      if (ctx.body && ctx.state.user) {
        ctx.body.hasGoogle = Boolean(ctx.state.user.googleSub);
      }

      if (!Array.isArray(ctx.body?.bands) || ctx.body.bands.length === 0) {
        return;
      }

      // Фільтруємо за списком живих id, а не за полем `deletedAt` у відповіді:
      // populate може приїхати з обмеженим набором полів, і тоді перевірка
      // поля мовчки пропускала б усе.
      const activeIds = new Set(
        (await findActiveBandIdsOf(strapi, ctx.state.user.id)).map(String)
      );

      ctx.body.bands = ctx.body.bands.filter((band) =>
        activeIds.has(String(band.id))
      );
    };

    plugin.controllers.user.updateMe = async (ctx) => {
      try {
        // Get the current authenticated user from the token
        const user = ctx.state.user;
  
        if (!user) {
          return ctx.badRequest('You must be authenticated to update your profile.');
        }
  
        // Get the data to update from the request body
        const updateData = ctx.request.body;
  
        // Define the fields that the user is allowed to update (for security)
        const allowedFields = ['username', 'email']; // Customize as needed
  
        // Filter out only the fields that are allowed to be updated
        const filteredData = Object.keys(updateData)
          .filter(key => allowedFields.includes(key))
          .reduce((obj, key) => {
            obj[key] = updateData[key];
            return obj;
          }, {});
  
        if (Object.keys(filteredData).length === 0) {
          return ctx.badRequest('No valid fields to update.');
        }
  
        // Update the user in the database
        const updatedUser = await strapi.entityService.update(
          'plugin::users-permissions.user', user.id, {
            data: filteredData,
          }
        );
  
        // Return the updated user data
        return ctx.send(updatedUser);
  
      } catch (err) {
        return ctx.badRequest('An error occurred while updating the user.', err);
      }
    };

    plugin.routes['content-api'].routes.push({
        method: "PUT",
        path: "/users/me",
        handler: "user.updateMe"
    })
  
    return plugin;
  };
  