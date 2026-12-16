/**
 * Compteur de bonus pour la Tour.
 *
 * `HoleStats.nbBonus` existait déjà ; la Tour ne suivait pas cette donnée.
 * Elle est nécessaire au classement « Top contributeurs » du feed (dégâts +
 * nombre de bonus récupérés).
 *
 * Convention : +1 par jeu validé ayant déclenché au moins un bonus
 * (jeu caché, genre/tag du mois ou backlog), comme pour le Trou.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema.alterTable("TowerStats", (table) => {
        table.integer("nbBonus").defaultTo(0);
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema.alterTable("TowerStats", (table) => {
        table.dropColumn("nbBonus");
    });
};
