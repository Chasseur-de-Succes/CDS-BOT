/**
 * Harmonise le nom du boss du Trou : « Camper-Hunter » (avec un tiret).
 *
 * Les nouvelles saisons utilisent `data/event/hole/bosses.js` ; cette migration
 * ne sert qu'aux saisons déjà lancées avec l'ancien libellé (espace).
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex("HoleBoss")
        .where({ name: "Camper Hunter" })
        .update({ name: "Camper-Hunter" });
};

exports.down = async (knex) => {
    await knex("HoleBoss")
        .where({ name: "Camper-Hunter" })
        .update({ name: "Camper Hunter" });
};
