/**
 * Crée les tables de l'événement Trou (Hole) :
 * - Hole : saison en cours, profondeur collective, état started/finished.
 * - HoleBoss : boss du Trou, HP et découverte.
 * - HoleStats : progression individuelle (contribution, dégâts, bonus).
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = async (knex) => {
    await knex.schema
        .createTable("Hole", (table) => {
            table.increments("id").primary();
            table
                .string("guildId", 255)
                .references("guildId")
                .inTable("GuildConfig")
                .onUpdate("NO ACTION")
                .onDelete("NO ACTION");
            table.integer("season");
            table.timestamp("start");
            table.boolean("started");
            table.timestamp("finish");
            table.boolean("finished");
            // Profondeur collective : tous les joueurs alimentent le même trou.
            table.integer("currentDepth").defaultTo(0);
        })
        .createTable("HoleBoss", (table) => {
            table.increments("id").primary();
            table
                .integer("holeId")
                .references("id")
                .inTable("Hole")
                .onUpdate("NO ACTION")
                .onDelete("NO ACTION");
            table.string("name", 255);
            table.string("slug", 64);
            table.smallint("hp");
            table.smallint("maxHp");
            table.smallint("season");
            table.smallint("order");
            table
                .integer("killedBy")
                .references("id")
                .inTable("User")
                .onUpdate("NO ACTION")
                .onDelete("NO ACTION");
            table.boolean("isDiscovered").defaultTo(false);
        })
        .createTable("HoleStats", (table) => {
            table.increments("id").primary();
            table
                .integer("userId")
                .references("id")
                .inTable("User")
                .onUpdate("NO ACTION")
                .onDelete("NO ACTION");
            table.integer("season");
            table.timestamp("startDate");
            table.integer("nbValidatedGames").defaultTo(0);
            table
                .integer("currentBoss")
                .references("id")
                .inTable("HoleBoss")
                .onUpdate("NO ACTION")
                .onDelete("NO ACTION");
            table.integer("totalDamage").defaultTo(0);
            table.integer("nbBonus").defaultTo(0);
            table
                .specificType("completedGames", "varchar(255)[]")
                .defaultTo(knex.raw("ARRAY[]::varchar[]"));
        });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = async (knex) => {
    await knex.schema
        .dropTableIfExists("HoleStats")
        .dropTableIfExists("HoleBoss")
        .dropTableIfExists("Hole");
};
