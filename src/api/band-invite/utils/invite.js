'use strict';

const NAME_MAX_LENGTH = 60;
const GMAIL = ['gmail.com', 'googlemail.com'];

/**
 * Пошта в одному вигляді — щоб порівнювати набрану лідером з поштою Google.
 * Без `@` — це Gmail (`BAND-51`). Gmail не розрізняє крапок і тексту після `+`:
 * `i.van+band@gmail.com` і `ivan@gmail.com` — одна скринька. `null` — не пошта.
 */
function emailKey(typed) {
  const raw = String(typed ?? '').trim().toLowerCase();
  if (!raw) return null;
  const [local, domain, ...rest] = (raw.includes('@') ? raw : `${raw}@gmail.com`).split('@');
  if (rest.length || !/^[^\s,;<>()]+$/.test(local) || !/^[^\s@,;<>()]+\.[^\s@,;<>().]+$/.test(domain)) return null;
  if (!GMAIL.includes(domain)) return `${local}@${domain}`;
  const box = local.split('+')[0].replace(/\./g, '');
  return box ? `${box}@gmail.com` : null;
}

/** Що ввів лідер: імʼя, пошта чи обидва (`BAND-50`). `error` — код причини. */
function parseInvite(body) {
  const name = typeof body?.name === 'string' ? body.name.trim() : '';
  const typed = typeof body?.email === 'string' ? body.email.trim() : '';
  const email = emailKey(typed);
  if (typed && !email) return { error: 'bad-email' };
  if (!name && !email) return { error: 'empty' };
  if (name.length > NAME_MAX_LENGTH) return { error: 'long-name' };
  return { value: { name: name || typed.split('@')[0].slice(0, NAME_MAX_LENGTH), email } };
}

module.exports = { emailKey, parseInvite };
