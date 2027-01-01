'use strict';

/**
 * Ролі в гурті.
 *
 * НАВІЩО САМЕ ТАК: `band.users` — це manyToMany без атрибутів, у Strapi на
 * такому зв'язку роль не запишеш. Тому склад гурту лишається в `users` (усі
 * перевірки доступу читають саме його й про ролі нічого не знають), а роль
 * виводиться з окремих relations: `leader` — рівно один, `admins` і `guests` —
 * підмножини складу, що не перетинаються. Решта — учасники.
 *
 * Гість зараз має той самий доступ, що й учасник: роль лише зберігається й
 * показується. Обмеження функціональності — окремим кроком.
 */
const BAND_ROLES = {
  LEADER: 'leader',
  ADMIN: 'admin',
  MEMBER: 'member',
  GUEST: 'guest',
};

/** Populate, з яким гурт вміє відповісти на питання «яка тут у мене роль». */
const ROLE_POPULATE = {
  leader: { fields: ['id'] },
  admins: { fields: ['id'] },
  guests: { fields: ['id'] },
};

/** Роль юзера в гурті, завантаженому з `ROLE_POPULATE`. */
function roleOf(band, userId) {
  const id = Number(userId);
  const among = (people) => (people ?? []).some((person) => Number(person.id) === id);

  if (band?.leader && Number(band.leader.id) === id) return BAND_ROLES.LEADER;
  if (among(band?.admins)) return BAND_ROLES.ADMIN;
  if (among(band?.guests)) return BAND_ROLES.GUEST;
  return BAND_ROLES.MEMBER;
}

/** Запрошувати й прибирати людей (`BAND-31`). */
const managesPeople = (role) => role === BAND_ROLES.LEADER || role === BAND_ROLES.ADMIN;

/** Кого можна прибрати: лідера — нікому, адміна — лише лідеру (`BAND-56`). */
const canRemove = (role, target) =>
  managesPeople(role) &&
  target !== BAND_ROLES.LEADER &&
  (role === BAND_ROLES.LEADER || target !== BAND_ROLES.ADMIN);

module.exports = { BAND_ROLES, ROLE_POPULATE, roleOf, managesPeople, canRemove };
