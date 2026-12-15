const { createLogs } = require("../../envoiMsg");
const { daysDiff } = require("../../util");
const { EmbedBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const {
    HoleRepository,
    GuildConfigRepository,
} = require("../../../repositories");
const { MESSAGE } = require("../../../data/event/hole/constants.json");
const { refreshEventFeed } = require("../common/eventFeed");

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
 * Retourne les messages de proximité dont le seuil est franchi entre
 * l'ancienne et la nouvelle profondeur collective.
 *
 * @param {number} oldDepth
 * @param {number} newDepth
 * @param {number} maxDepth
 * @param {{PROXIMITY_MESSAGES?: Record<string, string>}} config
 * @returns {Array<{fraction: number, threshold: number, text: string}>}
 */
function getCrossedProximityThresholds(oldDepth, newDepth, maxDepth, config) {
    const messages = config?.PROXIMITY_MESSAGES ?? {};

    return Object.entries(messages)
        .map(([fraction, text]) => ({
            fraction: Number(fraction),
            threshold: Math.floor(Number(fraction) * maxDepth),
            text,
        }))
        .sort((a, b) => a.threshold - b.threshold)
        .filter(
            (entry) =>
                oldDepth < entry.threshold && newDepth >= entry.threshold,
        );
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

    // Le feed doit refléter la clôture (« Trou pacifié ✅ »), y compris en cas
    // d'annulation de la saison.
    await refreshEventFeed(client, guildId, seasonNumber);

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
    getCrossedProximityThresholds,
    endHole,
};
