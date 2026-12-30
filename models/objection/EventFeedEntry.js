const BaseModel = require("./BaseModel");

/**
 * @typedef {Object} EventFeedEntryRow
 * @property {number} id
 * @property {string | null} guildId
 * @property {number | null} season
 * @property {"tower" | "hole" | null} scope
 * @property {string | null} message
 * @property {Date | null} createdAt
 */

class EventFeedEntry extends BaseModel {
    static get tableName() {
        return "EventFeedEntry";
    }

    static get idColumn() {
        return "id";
    }
}

module.exports = EventFeedEntry;
