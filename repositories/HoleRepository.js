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
            .orderBy("season", "desc")
            .orderBy("id", "desc")
            .withGraphFetched("bosses")
            .first();
    }

    findCurrentSeason(guildId) {
        return this.Model.query()
            .select("id", "season", "start", "currentDepth")
            .where("guildId", guildId)
            .where("started", true)
            .orderBy("season", "desc")
            .orderBy("id", "desc")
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

    /**
     * Récupère le trou d'une saison, qu'il soit en cours ou terminé.
     * Nécessaire pour rafraîchir le feed après la fin du Trou.
     */
    findAnyByGuildIdAndSeason(guildId, season) {
        return this.Model.query()
            .where("guildId", guildId)
            .where("season", season)
            .orderBy("id", "desc")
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

    /**
     * Dernier boss vaincu du Trou : utilisé par le feed pour afficher la carte
     * « vaincue » après la fin de l'événement.
     */
    findLastDefeatedBoss(holeId, season) {
        return HoleBoss.query()
            .where("holeId", holeId)
            .where("season", season)
            .where("hp", "<=", 0)
            .whereNotNull("killedBy")
            .orderBy("order", "desc")
            .first();
    }

    revealBoss(id) {
        return HoleBoss.query().findById(id).patch({ isDiscovered: true });
    }

    /**
     * Révèle collectivement la faiblesse d'un boss du Trou.
     * Idempotent : ne touche que les lignes encore non découvertes.
     * @returns {Promise<boolean>} true si c'est la première découverte
     */
    async markWeaknessDiscovered(id) {
        const patched = await HoleBoss.query()
            .patch({ weaknessDiscovered: true })
            .where("id", id)
            .where("weaknessDiscovered", false)
            .returning("id");
        return patched.length > 0;
    }

    /**
     * Révèle collectivement le bouclier d'un boss du Trou.
     * Idempotent : ne touche que les lignes encore non découvertes.
     * @returns {Promise<boolean>} true si c'est la première découverte
     */
    async markShieldDiscovered(id) {
        const patched = await HoleBoss.query()
            .patch({ shieldDiscovered: true })
            .where("id", id)
            .where("shieldDiscovered", false)
            .returning("id");
        return patched.length > 0;
    }

    patchBoss(id, data) {
        return HoleBoss.query().findById(id).patch(data);
    }

    /**
     * Inflige des dégâts de façon atomique (verrou de ligne) et renvoie les PV
     * avant/après.
     *
     * @returns {Promise<{oldHp:number,newHp:number}|null>}
     */
    damageBoss(id, damage) {
        return HoleBoss.transaction(async (trx) => {
            const boss = await HoleBoss.query(trx).findById(id).forUpdate();
            if (!boss) return null;

            const oldHp = boss.hp ?? 0;
            const newHp = Math.max(0, oldHp - Number(damage));
            if (newHp !== oldHp) {
                await HoleBoss.query(trx).findById(id).patch({ hp: newHp });
            }
            return { oldHp, newHp };
        });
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

        return Hole.query().patchAndFetchById(holeId, { currentDepth });
    }
}

module.exports = new HoleRepository();
