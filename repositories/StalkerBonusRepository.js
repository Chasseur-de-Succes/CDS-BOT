const BaseRepository = require("./BaseRepository");
const { StalkerBonusClaim } = require("../models/objection");

class StalkerBonusRepository extends BaseRepository {
    constructor() {
        super(StalkerBonusClaim);
    }

    /**
     * Tente de réclamer le bonus « Stalker » d'un jeu pour une saison.
     *
     * Atomique : la contrainte `UNIQUE(season, appid)` fait échouer les INSERT
     * concurrents, ignorés grâce à `ON CONFLICT DO NOTHING`. Le premier joueur
     * à valider le jeu remporte donc le bonus.
     *
     * @param {object} params
     * @param {number} params.season
     * @param {number|string} params.appid
     * @param {number} params.userId
     * @returns {Promise<boolean>} true si le bonus vient d'être réclamé
     */
    async tryClaim({ season, appid, userId }) {
        const inserted = await this.Model.query()
            .insert([
                {
                    season,
                    appid: String(appid),
                    userId,
                },
            ])
            .onConflict(["season", "appid"])
            .ignore()
            .returning("id");

        return inserted.length > 0;
    }

    /**
     * Libère une réclamation (rollback d'une validation qui avait gagné le
     * bonus mais n'a pas abouti).
     *
     * Le filtre `userId` évite qu'un joueur dont la validation échoue supprime
     * la réclamation gagnée par un autre joueur sur le même jeu.
     *
     * @param {object} params
     * @param {number} params.season
     * @param {number|string} params.appid
     * @param {number} params.userId
     */
    release({ season, appid, userId }) {
        return this.Model.query()
            .where("season", season)
            .where("appid", String(appid))
            .where("userId", userId)
            .delete();
    }
}

module.exports = new StalkerBonusRepository();
