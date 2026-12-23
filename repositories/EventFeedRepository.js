const BaseRepository = require("./BaseRepository");
const { EventFeedEntry } = require("../models/objection");

// Nombre d'entrées conservées par scope ("tower" / "hole") et par saison.
const MAX_ENTRIES_PER_SCOPE = 20;

class EventFeedRepository extends BaseRepository {
    constructor() {
        super(EventFeedEntry);
    }

    /**
     * Ajoute une entrée au journal du feed, puis purge les plus anciennes
     * au-delà de MAX_ENTRIES_PER_SCOPE.
     *
     * @param {string} guildId
     * @param {number} season
     * @param {"tower" | "hole"} scope
     * @param {string} message
     * @returns {Promise<EventFeedEntryRow>}
     */
    async addEntry(guildId, season, scope, message) {
        // Discord limite les champs d'embed à 1024 caractères : on tronque
        // pour qu'un message trop long ne fasse jamais échouer une validation.
        const trimmed = String(message ?? "").slice(0, 500);

        const entry = await this.Model.query().insert({
            guildId,
            season,
            scope,
            message: trimmed,
        });

        // Purge : on garde les MAX_ENTRIES_PER_SCOPE derniers ids du scope.
        const kept = await this.Model.query()
            .select("id")
            .where("guildId", guildId)
            .where("season", season)
            .where("scope", scope)
            .orderBy("id", "desc")
            .limit(MAX_ENTRIES_PER_SCOPE);

        const keptIds = kept.map((row) => row.id);
        if (keptIds.length === MAX_ENTRIES_PER_SCOPE) {
            await this.Model.query()
                .delete()
                .where("guildId", guildId)
                .where("season", season)
                .where("scope", scope)
                .whereNotIn("id", keptIds);
        }

        return entry;
    }

    /**
     * Retourne les dernières entrées d'un scope, dans l'ordre chronologique
     * (la plus ancienne d'abord) pour l'affichage.
     *
     * @param {string} guildId
     * @param {number} season
     * @param {"tower" | "hole"} scope
     * @param {number} [limit=5]
     * @returns {Promise<EventFeedEntryRow[]>}
     */
    async findRecent(guildId, season, scope, limit = 5) {
        const entries = await this.Model.query()
            .where("guildId", guildId)
            .where("season", season)
            .where("scope", scope)
            .orderBy("id", "desc")
            .limit(limit);

        return entries.reverse();
    }

    /**
     * Supprime toutes les entrées d'une saison (appelé au démarrage).
     *
     * @param {string} guildId
     * @param {number} season
     */
    clearSeason(guildId, season) {
        return this.Model.query()
            .delete()
            .where("guildId", guildId)
            .where("season", season);
    }
}

module.exports = new EventFeedRepository();
