/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.up = function (knex) {
    return knex.schema.table("User", (table) => {
        table.timestamp("leftAt").nullable;
        table.timestamp("anonymizedAt").nullable;
    });
};

/**
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
exports.down = function (knex) {
    return knex.schema.table("User", (table) => {
        table.dropColumn("leftAt");
        table.dropColumn("anonymizedAt");
    });
};
