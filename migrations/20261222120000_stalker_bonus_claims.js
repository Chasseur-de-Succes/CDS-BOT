/**
 * Réclamation unique du bonus « Stalker » (jeux bonus d'admins).
 *
 * Un jeu de la liste ne peut déclencher son bonus qu'une seule fois par saison,
 * tous joueurs confondus. La contrainte `UNIQUE(season, appid)` garantit
 * l'unicité même en cas de validations simultanées : le premier INSERT gagne,
 * les suivants sont ignorés.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema.createTable("StalkerBonusClaim", (table) => {
        table.increments("id").primary();
        table.integer("season").notNullable();
        table.string("appid", 20).notNullable();
        table
            .integer("userId")
            .references("id")
            .inTable("User")
            .onUpdate("NO ACTION")
            .onDelete("CASCADE");
        table.timestamp("createdAt").defaultTo(knex.fn.now());

        table.unique(["season", "appid"]);
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema.dropTableIfExists("StalkerBonusClaim");
};
