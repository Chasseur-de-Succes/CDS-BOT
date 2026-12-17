const { AttachmentBuilder, EmbedBuilder } = require("discord.js");
const moment = require("moment-timezone");
const { NEW_SALON } = require("../../constants");
const { discordTimestamp } = require("../../discordFormatters");
const { getMonthName } = require("../../util");
const { GREEN } = require("../../../data/colors.json");
const TOWER_CONSTANTS = require("../../../data/event/tower/constants.json");
const HOLE_CONSTANTS = require("../../../data/event/hole/constants.json");
const {
    GuildConfigRepository,
    TowerRepository,
    TowerStatsRepository,
    HoleRepository,
    HoleStatsRepository,
    EventFeedRepository,
} = require("../../../repositories");
const { displayHealth } = require("./health");
const { buildBossInfoFields } = require("./bossInfo");
const { getBossThumbnail } = require("./bossImage");

// Délai de coalescence : une rafale de validations ne produit qu'une édition.
const REFRESH_DELAY_MS = 2000;
// Nombre d'actions affichées dans chaque embed.
const MAX_ACTIONS = 5;
// Marge sous la limite Discord de 6000 caractères pour l'ensemble des embeds.
const MAX_EMBED_CHARS = 5900;
const ACTIONS_FIELD = "📜 Dernières actions";

// "guildId:season" -> { timer, running, dirty }
const pendingRefresh = new Map();
// "guildId:season" -> { tower: { key, url }, hole: { key, url } }
// Permet de réutiliser l'URL CDN des images de boss et de ne les re-uploader
// que lorsque le boss change (ou au premier refresh après un redémarrage).
const thumbCache = new Map();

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
            name: ACTIONS_FIELD,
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
        name: ACTIONS_FIELD,
        value: value.length > 1024 ? `${value.slice(0, 1020)}…` : value,
    };
}

/**
 * Retire les lignes de lore contenant des placeholders de joueur / de jeu
 * (`${author}`, `${gameName}`) : dans le feed collectif, elles n'ont pas de
 * sens (elles concernent le joueur qui a déclenché l'événement).
 */
const LORE_PLACEHOLDER = /\$\{author\}|\$\{gameName\}/;

function stripPlaceholderLines(text) {
    if (!text) return "";
    return String(text)
        .split("\n")
        .filter((line) => !LORE_PLACEHOLDER.test(line))
        .join("\n")
        .trim();
}

/**
 * Lore d'un boss de la Tour (partie narrative de `created`).
 */
function getTowerLore(boss, season) {
    const bossMessages = TOWER_CONSTANTS.MESSAGE[String(season)]?.BOSS;
    const entry = Array.isArray(bossMessages)
        ? bossMessages[boss?.order ?? 0]
        : null;
    return stripPlaceholderLines(entry?.created);
}

/**
 * Épilogue d'un boss de la Tour vaincu (partie narrative de `killed`).
 */
function getTowerKilledLore(boss, season) {
    const bossMessages = TOWER_CONSTANTS.MESSAGE[String(season)]?.BOSS;
    const entry = Array.isArray(bossMessages)
        ? bossMessages[boss?.order ?? 0]
        : null;
    return stripPlaceholderLines(entry?.killed);
}

/**
 * Lore du boss du Trou.
 */
function getHoleLore(season) {
    const entry = HOLE_CONSTANTS.MESSAGE[String(season)]?.BOSS;
    return stripPlaceholderLines(entry?.created);
}

/**
 * Épilogue du boss du Trou (partie narrative de `killed`).
 */
function getHoleKilledLore(season) {
    const entry = HOLE_CONSTANTS.MESSAGE[String(season)]?.BOSS;
    return stripPlaceholderLines(entry?.killed);
}

/**
 * Embed d'introduction de la saison.
 */
function buildIntroEmbed(season) {
    const messages = TOWER_CONSTANTS.MESSAGE[String(season)];
    const content = messages?.INTRO_CONTENT || messages?.INTRO;
    if (!content) return null;

    // Les titres Markdown (`#`, `##`) ne sont pas interprétés dans une
    // description d'embed : on retire les dièses pour un rendu propre.
    const description = content.replace(/^#{1,6}\s*/gm, "");

    return new EmbedBuilder()
        .setTitle(`📖 Saison ${season}`)
        .setDescription(description)
        .setColor("#DC8514");
}

/**
 * Embed « Tour » du feed.
 */
function buildTowerFeedEmbed({
    tower,
    boss,
    bossAlive,
    combatants = 0,
    actions = [],
    season,
}) {
    const embed = new EmbedBuilder()
        .setTitle(`🗼 Tour - Saison ${season}`)
        .setColor("#DC8514");

    if (tower && tower.started === false) {
        const status = tower.finished
            ? "🏆 **Tour pacifiée** ✅"
            : "⛔ **Événement arrêté.**";
        const bossLine =
            boss && boss.hp <= 0 ? `\n\n**${boss.name}** - vaincu ✅` : "";
        const lore =
            boss && boss.hp <= 0 ? getTowerKilledLore(boss, season) : "";
        embed.setDescription(
            `${status}${bossLine}${lore ? `\n\n${lore}` : ""}`,
        );
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    if (!boss) {
        embed.setDescription("Aucun boss révélé - continuez à grimper.");
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    const lore = bossAlive
        ? getTowerLore(boss, season)
        : getTowerKilledLore(boss, season);
    const status = bossAlive
        ? `**${boss.name}** - \`${boss.hp}/${boss.maxHp}\` PV\n${displayHealth(boss)}`
        : `**${boss.name}** - vaincu ✅`;
    embed.setDescription(`${status}${lore ? `\n\n${lore}` : ""}`);

    const bossMessages = TOWER_CONSTANTS.MESSAGE[String(season)]?.BOSS;
    const nbPaliers =
        TOWER_CONSTANTS.SEASONS[String(season)]?.NB_PALIERS ??
        (Array.isArray(bossMessages) ? bossMessages.length : 0);
    if (nbPaliers > 0) {
        embed.addFields({
            name: "Palier",
            value: `${(boss.order ?? 0) + 1}/${nbPaliers}`,
            inline: true,
        });
    }

    if (bossAlive) {
        for (const field of buildBossInfoFields(boss)) {
            embed.addFields(field);
        }
        embed.addFields({
            name: "Combat",
            value: `👥 **${combatants}** joueur(s) au combat`,
            inline: true,
        });
    }

    embed.addFields(buildActionsField(actions));
    return embed;
}

/**
 * Embed « Trou » du feed.
 */
function buildHoleFeedEmbed({ hole, boss, bossAlive, actions = [], season }) {
    const config = HOLE_CONSTANTS.SEASONS[String(season)] ?? {};
    const maxDepth = config.ETAGE_PAR_PALIER ?? 0;
    const currentDepth = hole?.currentDepth ?? 0;

    const embed = new EmbedBuilder()
        .setTitle(`🕳️ Trou - Saison ${season}`)
        .setColor("#6B4F2A");

    const depthLine = `**Profondeur** -${currentDepth}/${maxDepth}`;

    if (hole && hole.started === false) {
        const status = hole.finished
            ? "🕳️ **Trou pacifié** ✅"
            : "⛔ **Événement arrêté.**";
        const bossLine =
            boss && boss.hp <= 0 ? `\n\n**${boss.name}** - vaincu ✅` : "";
        // Boss vaincu : l'épilogue reste affiché au-dessus des actions.
        const lore = boss && boss.hp <= 0 ? getHoleKilledLore(season) : "";
        embed.setDescription(
            `${depthLine}\n\n${status}${bossLine}${lore ? `\n\n${lore}` : ""}`,
        );
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    if (!boss) {
        embed.setDescription(`${depthLine}\n\nRien ne bouge encore au fond..`);
        embed.addFields(buildActionsField(actions));
        return embed;
    }

    const lore = bossAlive ? getHoleLore(season) : getHoleKilledLore(season);
    const status = bossAlive
        ? `**${boss.name}** - \`${boss.hp}/${boss.maxHp}\` PV\n${displayHealth(boss)}`
        : `**${boss.name}** - vaincu ✅`;
    embed.setDescription(
        `${depthLine}\n\n${status}${lore ? `\n\n${lore}` : ""}`,
    );
    embed.addFields(buildActionsField(actions));
    return embed;
}

/**
 * Embed « Indice du mois », alimenté par `Tower.msgClueId`.
 *
 * Si le job mensuel n'a pas encore relié l'indice (table remplie à la main),
 * on prend directement la ligne `MessageClue` du mois courant et on la relie,
 * pour que le feed l'affiche dès le prochain rafraîchissement.
 */
async function buildClueEmbed(tower) {
    // `moment().month()` est en base 0 : décembre = 11, comme `MessageClue.month`.
    const monthIndex = moment().tz("Europe/Paris").month();
    let clue = tower?.msgClueId
        ? await TowerRepository.findClueById(tower.msgClueId)
        : null;

    // La Tour peut être terminée depuis un autre mois : l'indice relié est
    // alors périmé et doit être remplacé par celui du mois courant.
    if (clue && clue.month !== monthIndex) {
        clue = null;
    }

    if (!clue) {
        clue = await TowerRepository.findCurrentClue(monthIndex);
        if (!clue) return null;
        if (tower?.id) {
            await TowerRepository.setMsgClueId(tower.id, clue.id).catch(
                () => {},
            );
        }
    }

    const fields = await TowerRepository.findClueFields(clue.id);
    const embed = new EmbedBuilder()
        .setTitle(`🏷️ Indice - ${getMonthName(clue.month)}`)
        .setDescription(
            clue.description || "Aucun indice disponible pour ce mois.",
        )
        .setColor(GREEN);

    if (fields.length === 0) {
        embed.addFields({ name: "???", value: "???", inline: true });
    } else {
        // Le libellé (Genre/Tag + numéro) est dans le nom du champ : la valeur
        // reste `???` tant que le champ n'est pas découvert, puis affiche le
        // vrai nom. Évite d'écrire deux fois la même chose.
        fields.forEach((field, index) => {
            const label = field.type === "genre" ? "Genre" : "Tag";
            embed.addFields({
                name: `${label} ${index + 1}`,
                value: field.found ? field.name : "???",
                inline: true,
            });
        });
    }

    return embed;
}

function formatTop(rows) {
    if (!rows || rows.length === 0) {
        return "*Aucun contributeur*";
    }

    return rows
        .map((row, index) => {
            const name = row.user?.discordId
                ? `<@${row.user.discordId}>`
                : (row.user?.username ?? "Joueur inconnu");
            // Les libellés sont dans le titre du champ : chaque ligne ne
            // contient que les nombres (jeux validés / bonus).
            return `${index + 1}. ${name} : ${row.nbValidatedGames ?? 0} / ${row.nbBonus ?? 0}`;
        })
        .join("\n");
}

/**
 * Embed « Top contributeurs » : top 3 Tour + top 3 Trou.
 */
async function buildTopEmbed(season, hasHole) {
    const towerTop = await TowerStatsRepository.findTopByValidatedGames(
        season,
        3,
    );

    const embed = new EmbedBuilder()
        .setTitle("🏆 Top contributeurs")
        .setColor("#DC8514")
        .addFields({
            name: "🗼 Tour (jeux / bonus)",
            value: formatTop(towerTop),
            inline: true,
        });

    if (hasHole) {
        const holeTop = await HoleStatsRepository.findTopByValidatedGames(
            season,
            3,
        );
        embed.addFields({
            name: "🕳️ Trou (jeux / bonus)",
            value: formatTop(holeTop),
            inline: true,
        });
    }

    return embed;
}

function embedSize(embed) {
    const data = embed.data ?? {};
    let size =
        (data.title?.length ?? 0) +
        (data.description?.length ?? 0) +
        (data.footer?.text?.length ?? 0);
    for (const field of data.fields ?? []) {
        size += (field.name?.length ?? 0) + (field.value?.length ?? 0);
    }
    return size;
}

/**
 * Tronque les journaux si l'ensemble des embeds dépasse la limite Discord
 * (6000 caractères au total).
 */
function enforceBudget(embeds) {
    let total = embeds.reduce((sum, embed) => sum + embedSize(embed), 0);
    if (total <= MAX_EMBED_CHARS) return;

    for (const embed of embeds) {
        for (const field of embed.data?.fields ?? []) {
            if (total <= MAX_EMBED_CHARS) return;
            if (field.name !== ACTIONS_FIELD) continue;

            const excess = total - MAX_EMBED_CHARS;
            const newLength = Math.max(80, field.value.length - excess - 10);
            field.value = `${field.value.slice(0, newLength)}…`;
            total = embeds.reduce((sum, item) => sum + embedSize(item), 0);
        }
    }
}

/**
 * Construit les embeds du feed à partir de l'état courant en base.
 * Les images carrées des boss sont posées en image d'embed.
 *
 * @returns {Promise<{
 *   tower: object | null,
 *   embeds: object[],
 *   thumbnails: Array<{ scope: string, embedIndex: number, key: string, file: string, name: string }>,
 * }>}
 */
async function buildFeedEmbeds(guildId, season) {
    const tower = await TowerRepository.findAnyByGuildIdAndSeason(
        guildId,
        season,
    );
    const embeds = [];
    const thumbnails = [];

    const intro = buildIntroEmbed(season);
    if (intro) embeds.push(intro);

    // --- Tour
    let boss = null;
    let bossAlive = false;
    let combatants = 0;
    if (tower) {
        boss = await TowerRepository.findCurrentBoss(tower.id, season);
        bossAlive = !!boss;
        if (!boss) {
            boss = await TowerRepository.findLastDefeatedBoss(tower.id, season);
        }
        if (boss && bossAlive) {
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
    const towerIndex = embeds.length;
    embeds.push(
        buildTowerFeedEmbed({
            tower,
            boss,
            bossAlive,
            combatants,
            actions: towerActions,
            season,
        }),
    );

    if (boss && season >= 2) {
        const thumb = await getBossThumbnail(boss, {
            event: "tower",
            order: boss.order,
        });
        if (thumb.file) {
            thumbnails.push({
                scope: "tower",
                embedIndex: towerIndex,
                key: `${boss.id}:${thumb.state}`,
                file: thumb.file,
                name: "thumb_tower.png",
            });
        }
    }

    // --- Trou
    const hasHole = !!HOLE_CONSTANTS.SEASONS[String(season)];
    if (hasHole) {
        const hole = await HoleRepository.findAnyByGuildIdAndSeason(
            guildId,
            season,
        );

        let holeBoss = null;
        let holeBossAlive = false;
        if (hole) {
            holeBoss = await HoleRepository.findCurrentBoss(hole.id, season);
            holeBossAlive = !!holeBoss;
            if (!holeBoss) {
                holeBoss = await HoleRepository.findLastDefeatedBoss(
                    hole.id,
                    season,
                );
            }
        }

        const holeActions = await EventFeedRepository.findRecent(
            guildId,
            season,
            "hole",
            MAX_ACTIONS,
        );
        const holeIndex = embeds.length;
        embeds.push(
            buildHoleFeedEmbed({
                hole,
                boss: holeBoss,
                bossAlive: holeBossAlive,
                actions: holeActions,
                season,
            }),
        );

        if (holeBoss && season >= 2) {
            const thumb = await getBossThumbnail(holeBoss, {
                event: "hole",
                order: holeBoss.order,
            });
            if (thumb.file) {
                thumbnails.push({
                    scope: "hole",
                    embedIndex: holeIndex,
                    key: `${holeBoss.id}:${thumb.state}`,
                    file: thumb.file,
                    name: "thumb_hole.png",
                });
            }
        }
    }

    // --- Indice du mois
    const clue = await buildClueEmbed(tower);
    if (clue) embeds.push(clue);

    // --- Top contributeurs
    embeds.push(await buildTopEmbed(season, hasHole));

    enforceBudget(embeds);
    return { tower, embeds, thumbnails };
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

function updateThumbCache(guildId, season, message, thumbnails) {
    const key = refreshKey(guildId, season);
    if (thumbnails.length === 0) {
        thumbCache.delete(key);
        return;
    }

    const next = {};
    for (const thumb of thumbnails) {
        next[thumb.scope] = {
            key: thumb.key,
            url: message.embeds[thumb.embedIndex]?.image?.url ?? null,
        };
    }
    thumbCache.set(key, next);
}

/**
 * Crée le message feed de la saison (envoi + épinglage) et enregistre son id.
 *
 * @param {object} client
 * @param {string} guildId
 * @param {number} season
 * @param {string | null} [previousFeedMsgId] feed de la saison précédente à
 *   supprimer pour ne garder qu'un seul message dans le salon
 * @returns {Promise<object | null>} le message créé
 */
async function createEventFeed(
    client,
    guildId,
    season,
    previousFeedMsgId = null,
) {
    try {
        const channel = await getEventChannel(client, guildId);
        if (!channel) {
            logger.warn({
                prefix: "FEED",
                message: `salon de l'événement introuvable (${guildId})`,
            });
            return null;
        }

        const { tower, embeds, thumbnails } = await buildFeedEmbeds(
            guildId,
            season,
        );

        for (const thumb of thumbnails) {
            embeds[thumb.embedIndex].setImage(`attachment://${thumb.name}`);
        }

        const payload = { embeds };
        if (thumbnails.length > 0) {
            payload.files = thumbnails.map(
                (thumb) =>
                    new AttachmentBuilder(thumb.file, { name: thumb.name }),
            );
        }

        const message = await channel.send(payload);
        await message.pin().catch(() => null);

        if (tower) {
            await TowerRepository.setFeedMsgId(tower.id, message.id);
        }
        updateThumbCache(guildId, season, message, thumbnails);

        // Un seul feed par salon : on retire celui de la saison précédente
        // une fois le nouveau créé (pas de trou si l'envoi échoue).
        if (previousFeedMsgId) {
            const oldFeed = await channel.messages
                .fetch(previousFeedMsgId)
                .catch(() => null);
            if (oldFeed) {
                await oldFeed.delete().catch(() => null);
            }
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
 */
async function refreshEventFeed(client, guildId, season) {
    try {
        const channel = await getEventChannel(client, guildId);
        if (!channel) return;

        const { tower, embeds, thumbnails } = await buildFeedEmbeds(
            guildId,
            season,
        );

        const feedMsgId = tower?.feedMsgId ?? null;
        let message = null;
        if (feedMsgId) {
            try {
                message = await channel.messages.fetch(feedMsgId);
            } catch (error) {
                // 10008 = Unknown Message : le feed a été supprimé.
                if (error?.code !== 10008) throw error;
                logger.warn({
                    prefix: "FEED",
                    message: "message feed supprimé, recréation ..",
                });
            }
        }

        const cache = thumbCache.get(refreshKey(guildId, season)) ?? {};
        // Un message recréé n'a plus ses pièces jointes : on force l'upload.
        const needsUpload =
            thumbnails.length > 0 &&
            (!message ||
                thumbnails.some((thumb) => {
                    const cached = cache[thumb.scope];
                    return !cached?.url || cached.key !== thumb.key;
                }));

        const payload = { embeds };
        if (needsUpload) {
            for (const thumb of thumbnails) {
                embeds[thumb.embedIndex].setImage(
                    `attachment://${thumb.name}`,
                );
            }
            payload.files = thumbnails.map(
                (thumb) =>
                    new AttachmentBuilder(thumb.file, { name: thumb.name }),
            );
            if (message) payload.attachments = [];
        } else {
            for (const thumb of thumbnails) {
                const url = cache[thumb.scope]?.url;
                if (url) {
                    embeds[thumb.embedIndex].setImage(url);
                }
            }
            if (message && message.attachments.size > 0) {
                payload.attachments = [];
            }
        }

        let edited;
        if (message) {
            edited = await message.edit(payload);
        } else {
            edited = await channel.send(payload);
            await edited.pin().catch(() => null);
            if (tower) {
                await TowerRepository.setFeedMsgId(tower.id, edited.id);
            }
        }
        updateThumbCache(guildId, season, edited, thumbnails);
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
