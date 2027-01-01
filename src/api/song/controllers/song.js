"use strict";

/**
 * song controller
 */

const { createCoreController } = require("@strapi/strapi").factories;
const generateUniqueName = require("../utils/uniqueNameGenerator");
const { findActiveBandsOf } = require("../../band/utils/soft-delete");

// Лише власні поля пісні: `owner` чи `song_collab_state` у тілі запиту перенесли
// б пісню в чужий гурт або забрали документ чужої (JUS-3).
const SONG_FIELDS = ["name", "bpm", "key", "timeSignature", "slate"];
const pickSongFields = (data) =>
  Object.fromEntries(Object.entries(data ?? {}).filter(([field]) => SONG_FIELDS.includes(field)));

module.exports = createCoreController("api::song.song", ({ strapi }) => ({
  async bandSongs(ctx) {
    const bandId = ctx.state.bandId;

    ctx.query.filters = {
      ...(ctx.query.filters || {}),
      owner: bandId,
    };

    const { data, meta } = await super.find(ctx);

    return { data, meta };
  },
  // Пошук пісні по всіх гуртах юзера, згрупований по гуртах: однойменні пісні
  // в різних гуртах — різні пісні, тож зливати їх в один список не можна.
  async searchMySongs(ctx) {
    const query = String(ctx.query.q ?? '').trim();

    // Порожній запит не шукаємо: інакше віддали б усі пісні всіх гуртів.
    if (!query) {
      return { data: [] };
    }

    const bands = await findActiveBandsOf(strapi, ctx.state.user.id);

    if (bands.length === 0) {
      return { data: [] };
    }

    const songs = await strapi.entityService.findMany('api::song.song', {
      filters: {
        owner: { id: { $in: bands.map((band) => band.id) } },
        name: { $containsi: query },
      },
      fields: ['id', 'name'],
      populate: { owner: { fields: ['id'] } },
      sort: { name: 'asc' },
      // Стеля на випадок запиту в одну літеру — екран усе одно стільки не
      // покаже, а тягнути всю бібліотеку немає сенсу.
      limit: 100,
    });

    // Групи заводимо наперед, у порядку назв гуртів: так порядок секцій
    // не стрибає від запиту до запиту.
    const groups = new Map(
      [...bands]
        .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))
        .map((band) => [band.id, { band: { id: band.id, name: band.name }, songs: [] }])
    );

    songs.forEach((song) => {
      groups.get(song.owner?.id)?.songs.push({ id: song.id, name: song.name });
    });

    return {
      data: [...groups.values()].filter((group) => group.songs.length > 0),
    };
  },
  async findOneBandSong(ctx) {
    const song = ctx.state.song;

    return { data: song };
  },
  async customCreate(ctx) {
    const bandId = ctx.state.bandId;
    const songData = ctx.request.body.data;

    const name = await generateUniqueName(songData.name, ctx, strapi);

    const createdSong = await strapi.entityService.create('api::song.song', {
      data: {
        ...pickSongFields(songData),
        owner: bandId,
        name
      },
    });

    return { data: createdSong };
  },
  async customUpdate(ctx) {
    const song = ctx.state.song;
    const songData = ctx.request.body.data;

    const updatedSong = await strapi.entityService.update('api::song.song', song.id, {
      data: pickSongFields(songData),
    });

    return { data: updatedSong };
  },
  async customDelete(ctx) {
    const song = ctx.state.song;

    const deletedEntity = await strapi.entityService.delete('api::song.song', song.id);

    return ctx.send({ message: 'Deleted successfully', data: deletedEntity });
  },
  // Тимчасово вимкнено: копія з `populate: '*'` забирала в оригіналу
  // one-to-one `song_collab_state` разом з примітками (пісня 208, 2026-09-19).
  copySong: () => null,
}));
