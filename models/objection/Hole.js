const BaseModel = require("./BaseModel");

/**
 * @typedef {Object} HoleRow
 * @property {number} id
 * @property {string | null} guildId
 * @property {number | null} season
 * @property {Date | null} start
 * @property {boolean | null} started
 * @property {Date | null} finish
 * @property {boolean | null} finished
 * @property {number | null} currentDepth
 */

class Hole extends BaseModel {
    static get tableName() {
        return "Hole";
    }

    static get idColumn() {
        return "id";
    }

    static get relationMappings() {
        const GuildConfig = require("./GuildConfig");
        const HoleBoss = require("./HoleBoss");

        return {
            guildConfig: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: GuildConfig,
                join: {
                    from: "Hole.guildId",
                    to: "GuildConfig.guildId",
                },
            },
            bosses: {
                relation: BaseModel.HasManyRelation,
                modelClass: HoleBoss,
                join: {
                    from: "Hole.id",
                    to: "HoleBoss.holeId",
                },
            },
        };
    }
}

module.exports = Hole;
