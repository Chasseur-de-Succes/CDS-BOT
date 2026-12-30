/**
 * Feed auto-mis à jour de l'événement Tour / Trou.
 *
 * - `Tower.feedMsgId` : id du message « feed » épinglé de la saison (un seul
 *   message édité, contenant les embeds Tour et Trou).
 * - `EventFeedEntry` : journal des dernières actions, persisté en base pour
 *   survivre à un redémarrage du bot. Purgé à 20 entrées par scope.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema.alterTable("Tower", (table) => {
        table.string("feedMsgId", 255);
    });

    await knex.schema.createTable("EventFeedEntry", (table) => {
        table.increments("id").primary();
        table
            .string("guildId", 255)
            .references("guildId")
            .inTable("GuildConfig")
            .onUpdate("NO ACTION")
            .onDelete("NO ACTION");
        table.integer("season");
        // "tower" | "hole"
        table.string("scope", 16);
        table.string("message", 500);
        table.timestamp("createdAt").defaultTo(knex.fn.now());
        table.index(["guildId", "season", "scope", "id"]);
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema.dropTableIfExists("EventFeedEntry");
    await knex.schema.alterTable("Tower", (table) => {
        table.dropColumn("feedMsgId");
    });
};
