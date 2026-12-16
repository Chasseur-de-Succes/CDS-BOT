const BaseRepository = require("./BaseRepository");
const {
    Tower,
    MessageClue,
    ClueField,
    TowerBoss,
} = require("../models/objection");

class TowerRepository extends BaseRepository {
    constructor() {
        super(Tower);
    }

    findByGuildIdAndStarted(guildId) {
        return this.Model.query()
            .where("guildId", guildId)
            .where("started", true)
            .withGraphFetched("messageClue")
            .first();
    }

    findCurrentSeason(guildId) {
        return this.Model.query()
            .select("id", "season", "start")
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

    /**
     * Récupère la tour d'une saison, qu'elle soit en cours ou terminée.
     * Utilisé par le Trou, qui réutilise l'indice mensuel de la Tour même
     * après la fin de cette dernière.
     */
    findAnyByGuildIdAndSeason(guildId, season) {
        return this.Model.query()
            .where("guildId", guildId)
            .where("season", season)
            .orderBy("id", "desc")
            .first();
    }

    findLatestByGuildId(guildId) {
        return this.Model.query()
            .where("guildId", guildId)
            .orderBy("season", "desc")
            .first();
    }

    /**
     * Enregistre l'id du message feed de la saison.
     * @param {number} id id de la ligne Tower
     * @param {string} feedMsgId
     */
    setFeedMsgId(id, feedMsgId) {
        return this.Model.query().findById(id).patch({ feedMsgId });
    }

    /**
     * Relie la saison à l'indice du mois affiché dans le feed.
     * @param {number} id id de la ligne Tower
     * @param {number | null} msgClueId id de la ligne MessageClue
     */
    setMsgClueId(id, msgClueId) {
        return this.Model.query().findById(id).patch({ msgClueId });
    }

    /* Boss */
    findCurrentBoss(towerId, season) {
        return TowerBoss.query()
            .where("towerId", towerId)
            .where("season", season)
            .where("hp", ">", 0)
            .where("isDiscovered", true)
            .orderBy("order")
            .first();
    }

    findBoss(towerId, season, order) {
        return TowerBoss.query()
            .where("towerId", towerId)
            .where("season", season)
            .where("order", order)
            .first();
    }

    findBosses(towerId, season) {
        return TowerBoss.query()
            .where("towerId", towerId)
            .where("season", season)
            .orderBy("order");
    }

    findBossById(id) {
        return TowerBoss.query().findById(id);
    }

    findAliveBoss(towerId, season) {
        return TowerBoss.query()
            .where("towerId", towerId)
            .where("season", season)
            .where("hp", ">", 0)
            .first();
    }

    findAliveBossBySeason(season) {
        return TowerBoss.query()
            .where("season", season)
            .where("hp", ">", 0)
            .first();
    }

    /**
     * Dernier boss vaincu d'une tour : utilisé par le feed pour afficher la
     * carte « vaincue » entre deux révélations.
     */
    findLastDefeatedBoss(towerId, season) {
        return TowerBoss.query()
            .where("towerId", towerId)
            .where("season", season)
            .where("hp", "<=", 0)
            .orderBy("order", "desc")
            .first();
    }

    revealBoss(id) {
        return TowerBoss.query().findById(id).patch({ isDiscovered: true });
    }

    /**
     * Révèle collectivement la faiblesse d'un boss.
     * Idempotent : ne touche que les lignes encore non découvertes.
     * @returns {Promise<boolean>} true si c'est la première découverte
     */
    async markWeaknessDiscovered(id) {
        const patched = await TowerBoss.query()
            .patch({ weaknessDiscovered: true })
            .where("id", id)
            .where("weaknessDiscovered", false)
            .returning("id");
        return patched.length > 0;
    }

    /**
     * Révèle collectivement le bouclier d'un boss.
     * Idempotent : ne touche que les lignes encore non découvertes.
     * @returns {Promise<boolean>} true si c'est la première découverte
     */
    async markShieldDiscovered(id) {
        const patched = await TowerBoss.query()
            .patch({ shieldDiscovered: true })
            .where("id", id)
            .where("shieldDiscovered", false)
            .returning("id");
        return patched.length > 0;
    }

    patchBoss(id, data) {
        return TowerBoss.query().findById(id).patch(data);
    }

    async isAllBossDead(season) {
        return (
            (await TowerBoss.query()
                .where("season", season)
                .where("hp", ">", 0)
                .resultSize()) === 0
        );
    }

    /* Clue Field && Message Clue*/
    findCurrentClue(month) {
        return MessageClue.query().where("month", month).first();
    }
    findClueById(id) {
        return MessageClue.query().findById(id);
    }
    findClueFields(id) {
        return ClueField.query().where("idMsgClue", id);
    }
    findMonthlyFields(msgClueId) {
        if (!msgClueId) return [];
        return ClueField.query()
            .select(
                "ClueField.id",
                "ClueField.name",
                "ClueField.value",
                "ClueField.type",
                "ClueField.found",
                "MessageClue.idMsg",
            )
            .join("MessageClue", "ClueField.idMsgClue", "MessageClue.id")
            .where("ClueField.idMsgClue", msgClueId)
            .orderBy("ClueField.value");
    }

    updateMessageClue(idMsgClue, data) {
        return MessageClue.query().findById(idMsgClue).patch(data);
    }

    updateClueField(id, data) {
        return ClueField.query().findById(id).patch(data);
    }
}

module.exports = new TowerRepository();
