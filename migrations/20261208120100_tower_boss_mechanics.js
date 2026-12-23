/**
 * Ajoute les mécaniques de la saison 2 aux boss de la Tour :
 * - slug : résolution des images via les constantes.
 * - faiblesse : type/valeur + bonus de coup critique.
 * - bouclier : objectif collectif, compteur, état et pourcentage de PV
 *   infligé quand le bouclier tombe.
 *
 * Les colonnes sont nullables (ou avec des valeurs par défaut neutres) pour
 * ne pas casser les boss des saisons précédentes.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema.alterTable("TowerBoss", (table) => {
        table.string("slug", 64);
        table.string("weaknessType", 32);
        table.string("weaknessValue", 255);
        table.integer("criticalBonus").defaultTo(2);
        table.string("shieldType", 32);
        table.string("shieldValue", 255);
        table.integer("shieldThreshold").defaultTo(0);
        table.integer("shieldCurrent").defaultTo(0);
        table.boolean("shieldActive").defaultTo(false);
        table.decimal("shieldBreakPercent", 5, 2).defaultTo(0.1);
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema.alterTable("TowerBoss", (table) => {
        table.dropColumn("slug");
        table.dropColumn("weaknessType");
        table.dropColumn("weaknessValue");
        table.dropColumn("criticalBonus");
        table.dropColumn("shieldType");
        table.dropColumn("shieldValue");
        table.dropColumn("shieldThreshold");
        table.dropColumn("shieldCurrent");
        table.dropColumn("shieldActive");
        table.dropColumn("shieldBreakPercent");
    });
};
