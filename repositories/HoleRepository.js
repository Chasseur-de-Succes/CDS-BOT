const BaseRepository = require("./BaseRepository");
const { Hole, HoleBoss } = require("../models/objection");

class HoleRepository extends BaseRepository {
    constructor() {
        super(Hole);
    }

    findByGuildIdAndStarted(guildId) {
        return this.Model.query()
            .where("guildId", guildId)
            .where("started", true)
            .withGraphFetched("bosses")
            .first();
    }

    findCurrentSeason(guildId) {
        return this.Model.query()
            .select("id", "season", "start", "currentDepth")
            .where("guildId", guildId)
            .where("started", true)
            .first();
    }

    findByGuildIdAndSeason(guildId, season) {
        return this.Model.query()
            .where("guildId", guildId)
            .where("season", season)
            .where("started", true)
            .first();
    }

    findLatestByGuildId(guildId) {
        return this.Model.query()
            .where("guildId", guildId)
            .orderBy("season", "desc")
            .first();
    }

    /* Boss */
    findCurrentBoss(holeId, season) {
        return HoleBoss.query()
            .where("holeId", holeId)
            .where("season", season)
            .where("hp", ">", 0)
            .where("isDiscovered", true)
            .orderBy("order")
            .first();
    }

    findBoss(holeId, season, order) {
        return HoleBoss.query()
            .where("holeId", holeId)
            .where("season", season)
            .where("order", order)
            .first();
    }

    findAliveBoss(holeId, season) {
        return HoleBoss.query()
            .where("holeId", holeId)
            .where("season", season)
            .where("hp", ">", 0)
            .first();
    }

    revealBoss(id) {
        return HoleBoss.query().findById(id).patch({ isDiscovered: true });
    }

    patchBoss(id, data) {
        return HoleBoss.query().findById(id).patch(data);
    }

    createBosses(holeId, season, bosses) {
        return HoleBoss.query().insert(
            bosses.map((boss, index) => ({
                holeId,
                season,
                name: boss.name,
                slug: boss.slug,
                hp: boss.hp,
                maxHp: boss.maxHp ?? boss.hp,
                order: boss.order ?? index,
                isDiscovered: false,
            })),
        );
    }

    async isAllBossDead(holeId, season) {
        return (
            (await HoleBoss.query()
                .where("holeId", holeId)
                .where("season", season)
                .where("hp", ">", 0)
                .resultSize()) === 0
        );
    }

    /**
     * Incrémente la profondeur collective du Trou.
     * @param {number} holeId
     * @param {number} step
     * @param {number | null} maxDepth plafond optionnel (ETAGE_PAR_PALIER)
     */
    incrementDepth(holeId, step = 1, maxDepth = null) {
        const currentDepth =
            maxDepth != null
                ? Hole.raw('LEAST(COALESCE("currentDepth", 0) + ?, ?)', [
                      step,
                      maxDepth,
                  ])
                : Hole.raw('COALESCE("currentDepth", 0) + ?', [step]);

        return Hole.query().findById(holeId).patchAndFetch({ currentDepth });
    }
}

module.exports = new HoleRepository();
