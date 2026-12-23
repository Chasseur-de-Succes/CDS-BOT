const BaseModel = require("./BaseModel");

/**
 * @typedef {Object} HoleStatsRow
 * @property {number} id
 * @property {number | null} userId
 * @property {number | null} season
 * @property {Date | null} startDate
 * @property {number | null} nbValidatedGames
 * @property {number | null} currentBoss
 * @property {number | null} totalDamage
 * @property {number | null} nbBonus
 * @property {string[] | null} completedGames
 */

class HoleStats extends BaseModel {
    static get tableName() {
        return "HoleStats";
    }

    static get idColumn() {
        return "id";
    }

    static get relationMappings() {
        const HoleBoss = require("./HoleBoss");
        const User = require("./User");

        return {
            user: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: User,
                join: {
                    from: "HoleStats.userId",
                    to: "User.id",
                },
            },
            currentHoleBoss: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: HoleBoss,
                join: {
                    from: "HoleStats.currentBoss",
                    to: "HoleBoss.id",
                },
            },
        };
    }
}

module.exports = HoleStats;
