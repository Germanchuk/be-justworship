'use strict';

const { ApplicationError } = require('@strapi/utils').errors;

/** Помилка з кодом причини, який PWA показує своїми словами. */
function codeError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

/**
 * Код іде до PWA в `details.code`. Завжди ApplicationError (400): ForbiddenError
 * з контролера Strapi замінює голим 403 і губить код.
 */
const fail = (code) => {
  throw new ApplicationError(code, { code });
};

/** Помилки сервісу з кодом — у відповідь; решта — як є. */
async function run(fn) {
  try {
    return await fn();
  } catch (err) {
    if (!err?.code) throw err;
    return fail(err.code);
  }
}

module.exports = { codeError, fail, run };
