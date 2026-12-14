'use strict';

const crypto = require('crypto');

/**
 * Незавершені входи через Google (ADR-0021) — у памʼяті процесу. Перезапуск
 * їх губить: людина просто тисне «Увійти через Google» ще раз.
 *
 *   вхід:   id → { secretHash, nonce, mode, returnTo, at, tries, identity?, proof? }
 *   квиток: ticket → { identity, at } — Google-особа, яку ще треба прив'язати
 *           до наявного акаунта чи зробити з неї новий.
 *
 * Забрати результат входу може лише той, хто його почав (`secret`) і разом з
 * тим бачив `proof` — код, який отримав браузер, що пройшов Google.
 */
const LOGIN_TTL_MS = 10 * 60 * 1000;
const TICKET_TTL_MS = 15 * 60 * 1000;
const MAX_ENTRIES = 500;
const MAX_TRIES = 5;

const random = (bytes) => crypto.randomBytes(bytes).toString('base64url');
const hash = (value) => crypto.createHash('sha256').update(String(value)).digest();
const sameHash = (value, expected) => crypto.timingSafeEqual(hash(value), expected);

/** Помилка з кодом, який контролер віддає PWA в `details.code`. */
function codeError(code) {
  const err = new Error(code);
  err.code = code;
  return err;
}

function createStore({ now = () => Date.now() } = {}) {
  const logins = new Map();
  const tickets = new Map();

  const purge = () => {
    const t = now();
    for (const [id, entry] of logins) if (t - entry.at > LOGIN_TTL_MS) logins.delete(id);
    for (const [ticket, entry] of tickets) if (t - entry.at > TICKET_TTL_MS) tickets.delete(ticket);
  };

  return {
    begin({ mode, returnTo }) {
      purge();
      if (logins.size >= MAX_ENTRIES) throw codeError('busy');
      const id = random(16);
      const secret = random(32);
      const nonce = random(16);
      logins.set(id, { secretHash: hash(secret), nonce, mode, returnTo, at: now(), tries: 0 });
      return { id, secret, nonce };
    },

    /** Вхід, на який повернувся Google; `null` — невідомий чи застарілий. */
    peek(id) {
      purge();
      return (typeof id === 'string' && logins.get(id)) || null;
    },

    /** Google підтвердив особу — шестизначний `proof` для того, хто її забере. */
    settle(id, identity) {
      const entry = logins.get(id);
      if (!entry) throw codeError('expired');
      entry.identity = identity;
      entry.proof = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      return entry.proof;
    },

    claim({ id, secret, proof }) {
      purge();
      const entry = logins.get(id);
      if (!entry || !sameHash(secret, entry.secretHash)) throw codeError('expired');
      if (!entry.identity) throw codeError('not-ready');
      if (String(proof).trim() !== entry.proof) {
        entry.tries += 1;
        if (entry.tries >= MAX_TRIES) logins.delete(id);
        throw codeError('bad-proof');
      }
      logins.delete(id);
      return { mode: entry.mode, identity: entry.identity };
    },

    issueTicket(identity) {
      purge();
      const ticket = random(32);
      tickets.set(ticket, { identity, at: now() });
      return ticket;
    },

    takeTicket(ticket) {
      purge();
      const entry = typeof ticket === 'string' ? tickets.get(ticket) : undefined;
      if (!entry) throw codeError('expired');
      tickets.delete(ticket);
      return entry.identity;
    },
  };
}

module.exports = { createStore, codeError, MAX_TRIES };
