/**
 * Filet de sécurité pour les bases où la migration précédente a déjà été
 * appliquée avec l'ancien libellé « Camper Hunter » (espace).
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
