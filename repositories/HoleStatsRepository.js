const BaseRepository = require("./BaseRepository");
const { HoleStats } = require("../models/objection");

class HoleStatsRepository extends BaseRepository {
    constructor() {
        super(HoleStats);
    }

    findByUserAndSeason(userDb, season) {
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

    /**
     * Récupère la ligne HoleStats de l'utilisateur, ou la crée si absente.
     * Utilisé par l'inscription couplée Tour + Trou.
     */
    async ensureForUser(userDb, season) {
        const existing = await this.findByUserAndSeason(userDb, season);
        if (existing) return existing;

        return this.Model.query().insert({
            userId: userDb.id,
            season,
            startDate: new Date(),
        });
    }

    async completeGames(userDb, season, appid) {
        await this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbValidatedGames: HoleStats.raw(
                    'COALESCE("nbValidatedGames", 0) + 1',
                ),
                completedGames: HoleStats.raw(
                    'COALESCE("completedGames", ARRAY[]::varchar[]) || ARRAY[?]::varchar[]',
                    [appid],
                ),
            });
    }

    /**
     * Annule une validation consommée par erreur (ex. Trou fermé pendant le
     * collector) : retire l'appid et décrémente le compteur, sans passer sous 0.
     */
    async rollbackGame(userDb, season, appid) {
        await this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbValidatedGames: HoleStats.raw(
                    'GREATEST(COALESCE("nbValidatedGames", 0) - 1, 0)',
                ),
                completedGames: HoleStats.raw(
                    'array_remove(COALESCE("completedGames", ARRAY[]::varchar[]), ?)',
                    [String(appid)],
                ),
            });
    }

    setCurrentBoss(userDb, season, bossId) {
        return this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({ currentBoss: bossId });
    }

    addDamage(userDb, season, dmg) {
        return this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                totalDamage: HoleStats.raw('COALESCE("totalDamage", 0) + ?', [
                    dmg,
                ]),
            });
    }

    addBonus(userDb, season) {
        return this.Model.query()
            .where("userId", userDb.id)
            .where("season", season)
            .patch({
                nbBonus: HoleStats.raw('COALESCE("nbBonus", 0) + 1'),
            });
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
     * C'est le classement affiché par `/trou classement` et par le feed.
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
                HoleStats.query()
                    .select(
                        "userId",
                        "nbValidatedGames",
                        HoleStats.raw(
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
                HoleStats.query()
                    .select(
                        "userId",
                        "totalDamage",
                        HoleStats.raw(
                            'RANK() OVER (ORDER BY "totalDamage" DESC) as rank',
                        ),
                    )
                    .where("season", season)
                    .as("ranked_stats"),
            )
            .where("userId", userDb.id)
            .first();
    }
}

module.exports = new HoleStatsRepository();
