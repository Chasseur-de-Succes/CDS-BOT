const { PRIVATE_JOKES } = require("../../../data/event/tower/constants.json");
const { createLogs } = require("../../envoiMsg");
const { daysDiff } = require("../../util");
const { TowerRepository } = require("../../../repositories");
const { displayHealth } = require("../common/health");
const { refreshEventFeed } = require("../common/eventFeed");

/**
 * Récupère une private joke aléatoire à partir de la liste définie dans les constantes
 * @returns {string}
 */
function getRandomPrivateJokes() {
    return PRIVATE_JOKES[Math.floor(Math.random() * PRIVATE_JOKES.length)];
}

/**
 * Vérifie si tous les boss d'une saison sont morts
 * Comportement actuel :
 *  - seasons 0, 1, 2 : vérifie l'existence de boss avec hp > 0 (retourne true si aucun vivant).
 *  - autres saisons : retourne false (implémentation future possible).
 * @param {number} season Numéro de la saison
 * @returns {Promise<*|boolean>} True si tous les boss sont morts, sinon false
 */
async function isAllBossDead(season) {
    switch (season) {
        case 0:
        case 1:
        case 2:
            return await TowerRepository.isAllBossDead(season);
        default:
            return false;
    }
}

/**
 * Soigne le boss.
 *
 * @param {Object} boss - Towerboss.
 * @returns {Promise<void>}
 */
async function healBoss(boss) {
    const healAmount = 1; // on soigne que de 1 quand même
    boss.hp = Math.min(boss.maxHp, boss.hp + healAmount); // pas + haut que le bord
    await boss.$query().patch({ hp: boss.hp });
}

/**
 * Fin de la saison : clôture la tour en cours et rafraîchit le feed.
 * Les données par joueur sont déjà persistées dans `TowerStats` (une ligne par saison),
 * il n'y a donc plus de backup/reset à faire côté utilisateur.
 * @param {Object} client - Instance du bot
 * @param {number} seasonNumber - Numéro de la saison à terminer
 * @param {string} guildId - Id de la guilde
 * @param {boolean} [cancelled=false] - Indique si la saison a été annulée
 */
async function endSeason(client, seasonNumber, guildId, cancelled = false) {
    logger.info({
        prefix: "TOWER",
        message: `fin de la saison ${seasonNumber} ..`,
    });

    const tower = await TowerRepository.findByGuildIdAndSeason(
        guildId,
        seasonNumber,
    );

    await createLogs(
        client,
        guildId,
        !cancelled
            ? `🗼 TOWER : Saison ${seasonNumber} terminée`
            : `🗼 TOWER : Saison ${seasonNumber} arrêtée`,
        !cancelled ? "Évènement terminé !" : "Évènement arrêté !",
        tower ? `en ${daysDiff(tower.start, Date.now())} jours` : "",
        "#DC8514",
    );

    // clôture la tour en cours
    if (tower) {
        await TowerRepository.update(tower.id, {
            started: false,
            finished: !cancelled,
            finish: new Date(),
        });
    }

    // Le feed doit refléter la clôture (« Tour pacifiée ✅ » ou « Événement
    // arrêté »), y compris en cas d'annulation de la saison.
    await refreshEventFeed(client, guildId, seasonNumber);
}

module.exports = {
    displayHealth,
    getRandomPrivateJokes,
    isAllBossDead,
    healBoss,
    endSeason,
};
