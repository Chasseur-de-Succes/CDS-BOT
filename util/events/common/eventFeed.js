const { EmbedBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const { discordTimestamp } = require("../../discordFormatters");
const { SEASONS } = require("../../../data/event/hole/constants.json");
const {
    GuildConfigRepository,
    TowerRepository,
    TowerStatsRepository,
    HoleRepository,
    EventFeedRepository,
} = require("../../../repositories");
const { displayHealth } = require("./health");
const { buildBossInfoFields } = require("./bossInfo");

// Délai de coalescence : une rafale de validations ne produit qu'une édition.
const REFRESH_DELAY_MS = 2000;
// Nombre d'actions affichées dans chaque embed.
const MAX_ACTIONS = 5;

// "guildId:season" -> { timer, running }
const pendingRefresh = new Map();

function refreshKey(guildId, season) {
    return `${guildId}:${season}`;
}

/**
 * Rend une liste d'entrées du journal sous forme de champ d'embed.
 * Chaque ligne est préfixée d'un timestamp Discord auto-actualisé.
 */
function buildActionsField(actions) {
    if (!actions || actions.length === 0) {
        return {
            name: "📜 Dernières actions",
            value: "*Rien pour le moment..*",
        };
    }

    const value = actions
        .map((entry) => {
            const stamp = entry.createdAt
                ? `${discordTimestamp(new Date(entry.createdAt), "t")} `
                : "";
            return `${stamp}${entry.message}`;
        })
        .join("\n");

    // Discord limite la valeur d'un champ à 1024 caractères.
    return {
        name: "📜 Dernières actions",
        value: value.length > 1024 ? `${value.slice(0, 1020)}…` : value,
    };
}

/**
 * Embed « Tour » du feed.
 *
 * @param {object} options
 * @param {object | null} options.tower ligne Tower (peut être terminée)
 * @param {object | null} options.boss TowerBoss courant (révélé, vivant)
 * @param {number} options.combatants joueurs rattachés au boss
 * @param {Array} options.actions entrées du journal
 * @param {number} options.season
 */
function buildTowerFeedEmbed({
    tower,
    boss,
    combatants = 0,
    actions = [],
    season,
}) {
    const embed = new EmbedBuilder()
        .setTitle(`🗼 Tour — Saison ${season}`)
        .setColor("#DC8514")
        .setFooter({ text: "Mis à jour automatiquement" });

    if (tower && tower.started === false) {
        embed.setDescription("Tour pacifiée ✅");
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    if (!boss) {
        embed.setDescription("Aucun boss révélé — continuez à grimper.");
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    embed.setDescription(
        `**${boss.name}** — \`${boss.hp}/${boss.maxHp}\` PV\n${displayHealth(boss)}`,
    );

    for (const field of buildBossInfoFields(boss)) {
        embed.addFields(field);
    }

    embed.addFields({
        name: "Combat",
        value: `👥 **${combatants}** joueur(s) au combat`,
        inline: true,
    });

    embed.addFields(buildActionsField(actions));
    return embed;
}

/**
 * Embed « Trou » du feed.
 *
 * @param {object} options
 * @param {object | null} options.hole ligne Hole (peut être terminée)
 * @param {object | null} options.boss HoleBoss courant
 * @param {Array} options.actions entrées du journal
 * @param {number} options.season
 */
function buildHoleFeedEmbed({ hole, boss, actions = [], season }) {
    const config = SEASONS[String(season)] ?? {};
    const maxDepth = config.ETAGE_PAR_PALIER ?? 0;
    const currentDepth = hole?.currentDepth ?? 0;

    const embed = new EmbedBuilder()
        .setTitle(`🕳️ Trou — Saison ${season}`)
        .setColor("#6B4F2A")
        .setFooter({ text: "Mis à jour automatiquement" });

    const depthLine = `**Profondeur** -${currentDepth}/${maxDepth}`;

    if (hole && hole.started === false) {
        embed.setDescription(`${depthLine}\n\nTrou pacifié ✅`);
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    if (!boss) {
        embed.setDescription(`${depthLine}\n\nRien ne bouge encore au fond..`);
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    embed.setDescription(
        `${depthLine}\n\n**${boss.name}** — \`${boss.hp}/${boss.maxHp}\` PV\n${displayHealth(boss)}`,
    );
    embed.addFields(buildActionsField(actions));
    return embed;
}

/**
 * Construit les embeds du feed à partir de l'état courant en base.
 *
 * @param {string} guildId
 * @param {number} season
 * @returns {Promise<{ tower: object | null, embeds: object[] }>}
 */
async function buildFeedEmbeds(guildId, season) {
    const tower = await TowerRepository.findAnyByGuildIdAndSeason(
        guildId,
        season,
    );

    let boss = null;
    let combatants = 0;
    if (tower && tower.started !== false) {
        boss = await TowerRepository.findCurrentBoss(tower.id, season);
        if (boss) {
            combatants = await TowerStatsRepository.countByCurrentBoss(
                boss.id,
                season,
            );
        }
    }

    const towerActions = await EventFeedRepository.findRecent(
        guildId,
        season,
        "tower",
        MAX_ACTIONS,
    );

    const embeds = [
        buildTowerFeedEmbed({
            tower,
            boss,
            combatants,
            actions: towerActions,
            season,
        }),
    ];

    // Saison sans Trou (S1) : pas d'embed Trou.
    if (SEASONS[String(season)]) {
        const hole = await HoleRepository.findAnyByGuildIdAndSeason(
            guildId,
            season,
        );

        let holeBoss = null;
        if (hole && hole.started !== false) {
            holeBoss = await HoleRepository.findCurrentBoss(hole.id, season);
        }

        const holeActions = await EventFeedRepository.findRecent(
            guildId,
            season,
            "hole",
            MAX_ACTIONS,
        );

        embeds.push(
            buildHoleFeedEmbed({
                hole,
                boss: holeBoss,
                actions: holeActions,
                season,
            }),
        );
    }

    return { tower, embeds };
}

/**
 * Retrouve le salon de l'événement.
 * @returns {Promise<object | null>}
 */
async function getEventChannel(client, guildId) {
    const channelId = await GuildConfigRepository.getChannel(
        guildId,
        NEW_SALON.EVENT_TOWER,
    );
    if (!channelId) return null;
    return client.channels.cache.get(channelId) ?? null;
}

/**
 * Crée le message feed de la saison (envoi + épinglage) et enregistre son id.
 *
 * @param {object} client
 * @param {string} guildId
 * @param {number} season
 * @returns {Promise<object | null>} le message créé
 */
async function createEventFeed(client, guildId, season) {
    try {
        const channel = await getEventChannel(client, guildId);
        if (!channel) {
            logger.warn({
                prefix: "FEED",
                message: `salon de l'événement introuvable (${guildId})`,
            });
            return null;
        }

        const { tower, embeds } = await buildFeedEmbeds(guildId, season);

        const message = await channel.send({ embeds });
        await message.pin().catch(() => null);

        if (tower) {
            await TowerRepository.setFeedMsgId(tower.id, message.id);
        }

        return message;
    } catch (error) {
        logger.error({
            prefix: "FEED",
            message: `création du feed impossible : ${error.message}`,
        });
        return null;
    }
}

/**
 * Ajoute une entrée au journal du feed et programme un rafraîchissement.
 *
 * Ne doit jamais casser l'appelant : les erreurs sont seulement journalisées.
 *
 * @param {object} client
 * @param {string} guildId
 * @param {number} season
 * @param {"tower" | "hole"} scope
 * @param {string} message
 */
async function addFeedEntry(client, guildId, season, scope, message) {
    try {
        await EventFeedRepository.addEntry(guildId, season, scope, message);
    } catch (error) {
        logger.warn({
            prefix: "FEED",
            message: `entrée de journal non enregistrée : ${error.message}`,
        });
    }

    scheduleRefresh(client, guildId, season);
}

/**
 * Programme une édition du feed, coalescée sur REFRESH_DELAY_MS.
 */
function scheduleRefresh(client, guildId, season) {
    const key = refreshKey(guildId, season);
    const pending = pendingRefresh.get(key);

    // Une édition est en cours : on marque qu'il faudra repasser dessus.
    if (pending?.running) {
        pending.dirty = true;
        return;
    }

    if (pending?.timer) clearTimeout(pending.timer);

    const state = pending ?? { timer: null, running: false, dirty: false };
    state.timer = setTimeout(async () => {
        state.timer = null;
        state.running = true;
        state.dirty = false;
        try {
            await refreshEventFeed(client, guildId, season);
        } finally {
            state.running = false;
            if (state.dirty) {
                scheduleRefresh(client, guildId, season);
            } else {
                pendingRefresh.delete(key);
            }
        }
    }, REFRESH_DELAY_MS);

    pendingRefresh.set(key, state);
}

/**
 * Édite le message feed avec l'état courant. Recrée le message s'il a été
 * supprimé ou si son id est inconnu.
 *
 * @param {object} client
 * @param {string} guildId
 * @param {number} season
 */
async function refreshEventFeed(client, guildId, season) {
    try {
        const channel = await getEventChannel(client, guildId);
        if (!channel) return;

        const { tower, embeds } = await buildFeedEmbeds(guildId, season);

        const feedMsgId = tower?.feedMsgId ?? null;
        if (feedMsgId) {
            try {
                const message = await channel.messages.fetch(feedMsgId);
                await message.edit({ embeds });
                return;
            } catch (error) {
                // 10008 = Unknown Message : le feed a été supprimé.
                if (error?.code !== 10008) throw error;
                logger.warn({
                    prefix: "FEED",
                    message: "message feed supprimé, recréation ..",
                });
            }
        }

        const message = await channel.send({ embeds });
        await message.pin().catch(() => null);
        if (tower) {
            await TowerRepository.setFeedMsgId(tower.id, message.id);
        }
    } catch (error) {
        logger.error({
            prefix: "FEED",
            message: `rafraîchissement impossible : ${error.message}`,
        });
    }
}

module.exports = {
    buildTowerFeedEmbed,
    buildHoleFeedEmbed,
    buildFeedEmbeds,
    createEventFeed,
    addFeedEntry,
    refreshEventFeed,
    MAX_ACTIONS,
};
