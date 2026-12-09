const { createLogs } = require("../../envoiMsg");
const { daysDiff } = require("../../util");
const { EmbedBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const {
    HoleRepository,
    GuildConfigRepository,
} = require("../../../repositories");
const { MESSAGE } = require("../../../data/event/hole/constants.json");

/**
 * Affiche la profondeur collective du Trou (négative).
 * @param {{currentDepth?: number}} hole
 * @returns {string}
 */
function displayDepth(hole) {
    return `Profondeur -${hole?.currentDepth ?? 0}`;
}

/**
 * Vérifie si tous les boss du Trou sont morts.
 * @param {number} holeId
 * @param {number} season
 * @returns {Promise<boolean>}
 */
async function isAllBossDead(holeId, season) {
    return HoleRepository.isAllBossDead(holeId, season);
}

/**
 * Fin du Trou : clôture la ligne `Hole` en cours et, si annulée, affiche un
 * message de mauvais ending. Idempotent : si le Trou est déjà fermé, on
 * continue sans erreur.
 *
 * @param {Object} client
 * @param {number} seasonNumber
 * @param {string} guildId
 * @param {boolean} [cancelled=false]
 */
async function endHole(client, seasonNumber, guildId, cancelled = false) {
    logger.info({
        prefix: "HOLE",
        message: `fin du trou saison ${seasonNumber} ..`,
    });

    const hole = await HoleRepository.findByGuildIdAndSeason(
        guildId,
        seasonNumber,
    );

    await createLogs(
        client,
        guildId,
        !cancelled
            ? `🕳️ TROU : Saison ${seasonNumber} terminée`
            : `🕳️ TROU : Saison ${seasonNumber} arrêtée`,
        !cancelled ? "Évènement terminé !" : "Évènement arrêté !",
        hole ? `en ${daysDiff(hole.start, Date.now())} jours` : "",
        "#6B4F2A",
    );

    if (hole) {
        await HoleRepository.update(hole.id, {
            started: false,
            finished: !cancelled,
            finish: new Date(),
        });
    }

    // Message de fin (uniquement si annulé)
    if (cancelled) {
        const eventChannelId = await GuildConfigRepository.getChannel(
            guildId,
            NEW_SALON.EVENT_TOWER,
        );
        const eventChannel = client.channels.cache.get(eventChannelId);
        const messages = MESSAGE[String(seasonNumber)];
        if (!eventChannel || !messages) return;

        const aliveBoss = hole
            ? await HoleRepository.findAliveBoss(hole.id, seasonNumber)
            : null;

        const embedEnd = new EmbedBuilder()
            .setTitle("Fin de l'évènement")
            .setColor("#ff0000")
            .setDescription(
                aliveBoss ? messages.BAD_ENDING : messages.START_BAD_ENDING,
            )
            .setFooter({
                text: "Seuls ceux qui ne font rien n'échouent pas..",
            });

        eventChannel.send({ embeds: [embedEnd] });
    }
}

module.exports = {
    displayDepth,
    isAllBossDead,
    endHole,
};
