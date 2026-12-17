const BaseRepository = require("./BaseRepository");
const { TowerStats } = require("../models/objection");

class TowerStatsRepository extends BaseRepository {
    constructor() {
        super(TowerStats);
    }

    async findByUserAndSeason(userDb, season) {
        return this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .first();
    }

    async hasCompletedGames(userDb, season, appid) {
        const hasCompleted = await this.Model.query()
            .select(1)
            .where("userId", userDb.id)
            .where("season", season)
            .whereRaw('"completedGames" @> ARRAY[?]::varchar[]', [appid])
            .first();

        return !!hasCompleted;
    }

    async hasUserAndSeason(userDb, season) {
        return (
            (await this.Model.query()
                .where("userId", userDb.id)
                .where("season", season)
                .resultSize()) > 0
        );
    }

    async completeGames(userDb, season, appid) {
        await this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbValidatedGames: TowerStats.raw(
                    'COALESCE("nbValidatedGames", 0) + 1',
                ),
                completedGames: TowerStats.raw(
                    'COALESCE("completedGames", ARRAY[]::varchar[]) || ARRAY[?]::varchar[]',
                    [appid],
                ),
            });
    }

    /**
     * Annule une validation consommée par erreur (ex. Tour fermée pendant le
     * collector) : retire l'appid et décrémente le compteur, sans passer sous 0.
     */
    async rollbackGame(userDb, season, appid) {
        await this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbValidatedGames: TowerStats.raw(
                    'GREATEST(COALESCE("nbValidatedGames", 0) - 1, 0)',
                ),
                completedGames: TowerStats.raw(
                    'array_remove(COALESCE("completedGames", ARRAY[]::varchar[]), ?)',
                    [String(appid)],
                ),
            });
    }

    async incrementCurrentFloor(userDb, season, step = 1) {
        const stat = await TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .first();
        if (!stat) return null;

        return stat.$query().patchAndFetch({
            currentFloor: TowerStats.raw('COALESCE("currentFloor", 0) + ?', [
                step,
            ]),
        });
    }

    async decrementCurrentFloor(userDb, season, step = 1) {
        const stat = await TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .first();
        if (!stat) return null;

        return stat.$query().patchAndFetch({
            currentFloor: TowerStats.raw(
                'GREATEST(COALESCE("currentFloor", 0) - ?, 0)',
                [step],
            ),
        });
    }

    async setCurrentBoss(userDb, season, bossId) {
        return TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({ currentBoss: bossId });
    }

    async addDamage(userDb, season, dmg) {
        return TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                totalDamage: TowerStats.raw('COALESCE("totalDamage", 0) + ?', [
                    dmg,
                ]),
            });
    }

    async addCompletedGame(userDb, season, appid) {
        return TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                completedGames: TowerStats.raw(
                    'COALESCE("completedGames", ARRAY[]::varchar[]) || ARRAY[?]::varchar[]',
                    [appid],
                ),
            });
    }

    /**
     * +1 bonus pour un jeu validé avec au moins un bonus.
     * @param {object} userDb
     * @param {number} season
     */
    addBonus(userDb, season) {
        return TowerStats.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbBonus: TowerStats.raw('COALESCE("nbBonus", 0) + 1'),
            });
    }

    /**
     * Nombre de joueurs encore rattachés à un boss donné.
     *
     * `currentBoss` n'est jamais remis à NULL quand un boss meurt : le compteur
     * n'a donc de sens que pour un boss vivant (le feed n'affiche le champ que
     * dans ce cas).
     *
     * @param {number} bossId id du TowerBoss
     * @param {number} season
     * @returns {Promise<number>}
     */
    countByCurrentBoss(bossId, season) {
        return this.Model.query()
            .where("currentBoss", bossId)
            .where("season", season)
            .resultSize();
    }

    /* Classement */
    findTop10UsersBySeason(season, limit = 10) {
        return this.Model.query()
            .where("season", season)
            .orderBy("totalDamage", "desc")
            .withGraphFetched("user")
            .limit(limit);
    }

    /**
     * Top des joueurs par nombre de jeux validés.
     * C'est le classement affiché par `/tower classement` et par le feed.
     */
    findTopByValidatedGames(season, limit = 10) {
        return this.Model.query()
            .where("season", season)
            .orderByRaw('COALESCE("nbValidatedGames", 0) DESC')
            .withGraphFetched("user")
            .limit(limit);
    }

    /**
     * Rang du joueur pour le classement par jeux validés (footer).
     */
    findRankingByValidatedGames(season, userDb) {
        return this.Model.query()
            .select("rank", "nbValidatedGames")
            .from(
                TowerStats.query()
                    .select(
                        "userId",
                        "nbValidatedGames",
                        TowerStats.raw(
                            'RANK() OVER (ORDER BY COALESCE("nbValidatedGames", 0) DESC) as rank',
                        ),
                    )
                    .where("season", season)
                    .as("ranked_stats"),
            )
            .where("userId", userDb.id)
            .first();
    }

    findRankingForSeason(season, userDb) {
        return this.Model.query()
            .select("rank", "totalDamage")
            .from(
                TowerStats.query()
                    .select(
                        "userId",
                        "totalDamage",
                        // Calcule le rang ordonné par le score décroissant
                        TowerStats.raw(
                            'RANK() OVER (ORDER BY "totalDamage" DESC) as rank',
                        ),
                    )
                    // LE FILTRE DE SAISON DOIT ÊTRE ICI :
                    // On classe les joueurs uniquement au sein de la saison demandée
                    .where("season", season)
                    .as("ranked_stats"),
            )
            .where("userId", userDb.id)
            .first();
    }
}

module.exports = new TowerStatsRepository();
