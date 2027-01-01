'use strict';

/**
 * Людина B не бачить і не змінює даних гурту A (`ACC-16`, `ACC-17`, JUS-27).
 * Запуск: `yarn test:access` (потрібна локальна база: `make up`).
 */
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startStand } = require('./stand');

// Дозволи, які в проді стоять в адмінці понад ті, що видає `src/index.js`.
// Тримаємо й небезпечні: маршрути мають бути закриті, хоч би що там стояло.
const ADMIN_PANEL_GRANTS = [
  'api::band.band.find',
  'api::song.song.find',
  'api::song.song.findOne',
  'api::song.song.update',
  'api::church.church.find',
  'api::church.church.findOne',
  'plugin::users-permissions.user.me',
  'plugin::users-permissions.user.find',
  'plugin::users-permissions.user.update',
];

/** Слова, які є лише в даних A: знайшлися у відповіді B — витік. */
const MARK = 'СекретГуртуА';
const PASSWORD = 'not-a-real-password';

let stand;
let call;
const w = {}; // світ: люди, гурти, пісні, списки

const songPoint = (song) => ({ __component: 'list.song-point', song });
const noLeak = (response, what) => {
  assert.ok(!response.text.includes(MARK), `${what}: у відповіді дані гурту A`);
  assert.ok(!response.text.includes('"password"'), `${what}: у відповіді пароль`);
};

before(async () => {
  stand = await startStand();
  ({ call } = stand);
  const { strapi } = stand;
  const create = (uid, data) => strapi.entityService.create(uid, { data });

  const role = await strapi.query('plugin::users-permissions.role').findOne({ where: { type: 'authenticated' } });
  const permissions = strapi.query('plugin::users-permissions.permission');
  for (const action of ADMIN_PANEL_GRANTS) {
    if (!(await permissions.findOne({ where: { action, role: role.id } }))) {
      await permissions.create({ data: { action, role: role.id } });
    }
  }

  w.church = await create('api::church.church', { name: 'Спільна церква' });
  const user = (name) =>
    create('plugin::users-permissions.user', {
      username: name,
      email: `${name}@example.test`,
      password: PASSWORD,
      provider: 'local',
      confirmed: true,
      role: role.id,
      church: w.church.id,
    });
  w.a = await user('leader-a');
  w.mate = await user('mate-a');
  w.b = await user('leader-b');
  w.former = await user('former-a');

  const band = (name, leader, users, extra) =>
    create('api::band.band', { name, leader, users, church: w.church.id, ...extra });
  w.bandA = await band(`${MARK} гурт`, w.a.id, [w.a.id, w.mate.id, w.former.id]);
  w.bandB = await band('Гурт Б', w.b.id, [w.b.id]);
  w.deleted = await band('Видалений', w.a.id, [w.a.id], { deletedAt: new Date() });

  const song = (name, owner) => create('api::song.song', { name, owner: owner.id, key: 'D' });
  w.songA = await song(`${MARK} пісня`, w.bandA);
  w.songB = await song('Пісня Б', w.bandB);
  w.songDeleted = await song('Пісня видаленого', w.deleted);
  w.stateA = await create('api::song-collab-state.song-collab-state', {
    song: w.songA.id,
    linesState: Buffer.from(MARK).toString('base64'),
    version: 1,
  });

  const list = (title, owner, song_) =>
    create('api::list.list', { title, date: '2027-01-03', band: owner.id, points: [songPoint(song_.id)] });
  w.listA = await list(`${MARK} список`, w.bandA, w.songA);
  w.listB = await list('Список Б', w.bandB, w.songB);

  // Прибираємо людину тим самим шляхом, що й застосунок.
  const removed = await call(w.a, 'DELETE', `/bands/${w.bandA.id}/members/${w.former.id}`);
  assert.equal(removed.status, 200);
});

after(() => stand?.stop());

test('учасники A свої дані бачать: інакше решта тестів нічого не доводить', async () => {
  for (const who of [w.a, w.mate]) {
    for (const url of [
      `/bands/${w.bandA.id}/songs`,
      `/bands/${w.bandA.id}/songs/${w.songA.id}`,
      `/bands/${w.bandA.id}/lists/${w.listA.id}`,
      `/searchSongs?q=${encodeURIComponent(MARK)}`,
      '/myLists',
      '/myBands',
      '/users/me?populate[0]=bands',
    ]) {
      const response = await call(who, 'GET', url);
      assert.equal(response.status, 200, url);
      assert.ok(response.text.includes(MARK), url);
    }
  }
  const { json } = await call(w.a, 'GET', `/bands/${w.bandA.id}/lists/${w.listA.id}/gathering`);
  assert.equal(json.data.points[0].linesState, Buffer.from(MARK).toString('base64'));
});

test('кожен маршрут /bands/:bandId закритий для чужого, колишнього учасника й гостя без входу', async () => {
  const params = {
    bandId: w.bandA.id,
    songId: w.songA.id,
    listId: w.listA.id,
    userId: w.mate.id,
    inviteId: 1,
  };
  // Маршрути беремо із самої Strapi: новий потрапляє під тест без правок тут.
  const routes = Object.values(stand.strapi.api)
    .flatMap((api) => Object.values(api.routes ?? {}))
    .flatMap((router) => router.routes ?? [])
    .filter(({ path }) => path.startsWith('/bands/:bandId'));
  assert.ok(routes.length >= 15, `маршрутів гурту лише ${routes.length}`);

  for (const { method, path } of routes) {
    const url = path.replace(/:(\w+)/g, (_, name) => {
      assert.ok(params[name], `тест не знає параметра :${name} (${path})`);
      return params[name];
    });
    for (const [label, who] of [['чужий', w.b], ['колишній', w.former], ['без входу', null]]) {
      const response = await call(who, method, url, method === 'GET' ? undefined : {});
      assert.ok([401, 403].includes(response.status), `${label}: ${method} ${path} → ${response.status}`);
      noLeak(response, `${label}: ${method} ${path}`);
    }
  }
});

test('свій гурт в адресі не відкриває чужої пісні чи списку', async () => {
  for (const [method, url] of [
    ['GET', `/bands/${w.bandB.id}/songs/${w.songA.id}`],
    ['PUT', `/bands/${w.bandB.id}/songs/${w.songA.id}`],
    ['DELETE', `/bands/${w.bandB.id}/songs/${w.songA.id}`],
    ['POST', `/bands/${w.bandB.id}/songs/${w.songA.id}/copy`],
    ['GET', `/bands/${w.bandB.id}/lists/${w.listA.id}`],
    ['GET', `/bands/${w.bandB.id}/lists/${w.listA.id}/gathering`],
    ['PUT', `/bands/${w.bandB.id}/lists/${w.listA.id}`],
    ['DELETE', `/bands/${w.bandB.id}/lists/${w.listA.id}`],
  ]) {
    const response = await call(w.b, method, url, method === 'GET' ? undefined : {});
    assert.equal(response.status, 404, `${method} ${url}`);
    noLeak(response, `${method} ${url}`);
  }
});

test('базові маршрути Strapi закриті попри дозволи в адмінці (JUS-2, JUS-3)', async () => {
  for (const [method, url] of [
    ['GET', '/songs'],
    ['GET', `/songs/${w.songA.id}`],
    ['PUT', `/songs/${w.songA.id}`],
    ['GET', '/bands'],
    ['GET', `/bands/${w.bandA.id}`],
    ['GET', '/churches?populate[bands][populate][songs]=*'],
    ['GET', `/churches/${w.church.id}`],
    ['GET', '/currentChurchSongs'],
    ['GET', '/currentChurchLists'],
    ['GET', '/lists'],
    ['GET', `/lists/${w.listA.id}`],
    ['GET', '/song-collab-states'],
    ['PUT', `/users/${w.a.id}`],
    ['DELETE', `/users/${w.a.id}`],
  ]) {
    const response = await call(w.b, method, url, method === 'GET' ? undefined : { name: 'Зламано' });
    assert.ok([401, 403, 404, 405].includes(response.status), `${method} ${url} → ${response.status}`);
    noLeak(response, `${method} ${url}`);
  }
});

test('populate не виводить зі свого гурту в чужий і не віддає паролів (JUS-3)', async () => {
  const viaChurch = 'populate[church][populate][bands][populate][songs]=*';
  for (const url of [
    `/users/me?${viaChurch}`,
    `/bands/${w.bandB.id}/songs?populate[owner][${viaChurch.slice(0, 8)}]${viaChurch.slice(8)}`,
    `/bands/${w.bandB.id}/songs/${w.songB.id}?populate[]=owner.users`,
    `/bands/${w.bandB.id}/songs/${w.songB.id}?populate[]=owner.church.bands.songs`,
    '/myLists?populate[band][populate][church][populate][bands][populate][songs]=*',
    '/myBands',
    `/searchSongs?q=${encodeURIComponent(MARK)}`,
  ]) {
    const response = await call(w.b, 'GET', url);
    assert.ok([200, 400].includes(response.status), `${url} → ${response.status}`);
    noLeak(response, url);
  }
});

test('тіло запиту не переносить дані між гуртами (JUS-3)', async () => {
  const song = `/bands/${w.bandB.id}/songs/${w.songB.id}`;
  await call(w.b, 'PUT', song, { owner: w.bandA.id, song_collab_state: w.stateA.id });
  assert.equal((await call(w.b, 'GET', song)).status, 200);

  await call(w.b, 'POST', `/bands/${w.bandB.id}/songs`, { name: 'Нова', owner: w.bandA.id, song_collab_state: w.stateA.id });
  const state = await call('collab', 'GET', `/internal/songs/${w.songA.id}/collab-state`);
  assert.equal(state.json.version, 1);

  const list = `/bands/${w.bandB.id}/lists/${w.listB.id}`;
  for (const ref of [w.songA.id, String(w.songA.id), { id: w.songA.id }, { connect: [w.songA.id] }]) {
    for (const [method, url] of [['PUT', list], ['POST', `/bands/${w.bandB.id}/lists`]]) {
      const response = await call(w.b, method, url, { date: '2027-01-04', points: [songPoint(ref)] });
      assert.equal(response.status, 400, `${method} ${JSON.stringify(ref)}`);
      noLeak(response, `${method} ${JSON.stringify(ref)}`);
    }
  }
  await call(w.b, 'PUT', list, { title: 'Той самий', band: w.bandA.id });
  assert.equal((await call(w.b, 'GET', list)).status, 200);
});

test('collab: пісню й кімнату гурту відкриває лише учасник (JUS-4)', async () => {
  const allowed = async (url) => (await call('collab', 'GET', url)).json.allowed;
  const song = (id, who) => allowed(`/internal/songs/${id}/access-check?userId=${who.id}`);
  const band = (id, who) => allowed(`/internal/bands/${id}/access-check?userId=${who.id}`);
  const nobody = { id: 999999 };

  for (const who of [w.a, w.mate]) {
    assert.equal(await song(w.songA.id, who), true);
    assert.equal(await band(w.bandA.id, who), true);
  }
  for (const who of [w.b, w.former, nobody]) {
    assert.equal(await song(w.songA.id, who), false);
    assert.equal(await band(w.bandA.id, who), false);
  }
  // Видалений гурт закритий і для власного лідера.
  assert.equal(await song(w.songDeleted.id, w.a), false);
  assert.equal(await band(w.deleted.id, w.a), false);
});

test('внутрішні маршрути collab без його токена закриті', async () => {
  for (const [method, path] of [
    ['GET', `/internal/songs/${w.songA.id}/collab-state`],
    ['PUT', `/internal/songs/${w.songA.id}/collab-state`],
    ['GET', `/internal/songs/${w.songA.id}/access-check?userId=${w.a.id}`],
    ['GET', `/internal/bands/${w.bandA.id}/access-check?userId=${w.a.id}`],
  ]) {
    for (const who of [w.b, null]) {
      const response = await call(who, method, path, method === 'GET' ? undefined : {});
      assert.equal(response.status, 401, `${method} ${path}`);
      noLeak(response, path);
    }
  }
});

test('після всіх спроб дані A ті самі', async () => {
  const song = await call(w.a, 'GET', `/bands/${w.bandA.id}/songs/${w.songA.id}`);
  assert.equal(song.json.data.name, `${MARK} пісня`);
  const list = await call(w.a, 'GET', `/bands/${w.bandA.id}/lists/${w.listA.id}`);
  assert.equal(list.json.data.title, `${MARK} список`);
  assert.equal(list.json.data.points.length, 1);
  const members = await call(w.a, 'GET', `/bands/${w.bandA.id}/members`);
  assert.deepEqual(members.json.data.map(({ id }) => id).sort(), [w.a.id, w.mate.id].sort());
});
