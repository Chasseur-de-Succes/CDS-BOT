const BaseModel = require("./BaseModel");

/**
 * @typedef {Object} HoleBossRow
 * @property {number} id
 * @property {number | null} holeId
 * @property {string | null} name
 * @property {string | null} slug
 * @property {number | null} hp
 * @property {number | null} maxHp
 * @property {number | null} season
 * @property {number | null} order
 * @property {number | null} killedBy
 * @property {boolean | null} isDiscovered
 */

class HoleBoss extends BaseModel {
    static get tableName() {
        return "HoleBoss";
    }

    static get idColumn() {
        return "id";
    }

    static get relationMappings() {
        const Hole = require("./Hole");
        const HoleStats = require("./HoleStats");
        const User = require("./User");

        return {
            hole: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: Hole,
                join: {
                    from: "HoleBoss.holeId",
                    to: "Hole.id",
                },
            },
            killedByUser: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: User,
                join: {
                    from: "HoleBoss.killedBy",
                    to: "User.id",
                },
            },
            linkedHoleStats: {
                relation: BaseModel.HasManyRelation,
                modelClass: HoleStats,
                join: {
                    from: "HoleBoss.id",
                    to: "HoleStats.currentBoss",
                },
            },
        };
    }
}

module.exports = HoleBoss;
