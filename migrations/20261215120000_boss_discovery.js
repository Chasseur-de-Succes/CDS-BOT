/**
 * Ajoute la découverte collective des mécaniques de la saison 2 :
 * - weaknessDiscovered : la faiblesse a été exploitée au moins une fois.
 * - shieldDiscovered : la condition du bouclier a été remplie au moins une fois.
 *
 * Une fois à true, le flag reste à true : la découverte est collective et
 * définitive (le premier joueur qui déclenche la mécanique la révèle à tous).
 * La mort du boss force les deux flags à true.
 *
 * Les colonnes sont nullables pour ne pas casser les boss des saisons
 * précédentes (même convention que `tower_boss_mechanics`).
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema.alterTable("TowerBoss", (table) => {
        table.boolean("weaknessDiscovered").defaultTo(false);
        table.boolean("shieldDiscovered").defaultTo(false);
    });

    await knex.schema.alterTable("HoleBoss", (table) => {
        table.boolean("weaknessDiscovered").defaultTo(false);
        table.boolean("shieldDiscovered").defaultTo(false);
    });

    // Les boss déjà vaincus sont entièrement révélés.
    await knex("TowerBoss").where("hp", "<=", 0).update({
        weaknessDiscovered: true,
        shieldDiscovered: true,
    });
    await knex("HoleBoss").where("hp", "<=", 0).update({
        weaknessDiscovered: true,
        shieldDiscovered: true,
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema.alterTable("TowerBoss", (table) => {
        table.dropColumn("weaknessDiscovered");
        table.dropColumn("shieldDiscovered");
    });

    await knex.schema.alterTable("HoleBoss", (table) => {
        table.dropColumn("weaknessDiscovered");
        table.dropColumn("shieldDiscovered");
    });
};
