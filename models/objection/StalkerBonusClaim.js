const BaseModel = require("./BaseModel");

/**
 * @typedef {Object} StalkerBonusClaimRow
 * @property {number} id
 * @property {number} season
 * @property {string} appid
 * @property {number} userId
 * @property {Date} createdAt
 */

class StalkerBonusClaim extends BaseModel {
    static get tableName() {
        return "StalkerBonusClaim";
    }

    static get idColumn() {
        return "id";
    }

    static get relationMappings() {
        const User = require("./User");

        return {
            user: {
                relation: BaseModel.BelongsToOneRelation,
                modelClass: User,
                join: {
                    from: "StalkerBonusClaim.userId",
                    to: "User.id",
                },
            },
        };
    }
}

module.exports = StalkerBonusClaim;
