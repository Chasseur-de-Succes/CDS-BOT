const { createLogs } = require("../../envoiMsg");
const {
    SEASONS,
    MESSAGE,
    PRIVATE_JOKES,
} = require("../../../data/event/hole/constants.json");
const HOLE_BOSSES = require("../../../data/event/hole/bosses");
const { AttachmentBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const {
    GuildConfigRepository,
    HoleRepository,
    HoleStatsRepository,
    TowerRepository,
} = require("../../../repositories");
const { initDesc, initEmbed, pickRandom } = require("../common/embedUtils");
const { displayHealth } = require("../common/health");
const {
    computeGameBonuses,
    markMonthlyFieldsFound,
} = require("../tower/gameBonuses");
const { computeDamage } = require("../tower/bossCombat");
const { displayDepth, endHole } = require("./holeUtils");

function randomJoke() {
    return pickRandom(PRIVATE_JOKES);
}

/**
 * Résout les images d'un boss du Trou via son slug (repli sur l'ordre).
 */
function getBossImages(boss, season, order) {
    const definitions = HOLE_BOSSES[season] ?? [];
    const definition =
        definitions.find((entry) => entry.slug === boss?.slug) ??
        definitions[order];
    return definition?.images ?? {};
}

function randomFooter(season) {
    return pickRandom(MESSAGE[String(season)].BOSS.footer);
}

/**
 * Envoie les messages de proximité dont le seuil est franchi entre l'ancienne
 * et la nouvelle profondeur collective.
 */
async function sendProximityMessages(
    client,
    channelId,
    oldDepth,
    newDepth,
    maxDepth,
    config,
) {
    const channel = client.channels.cache.get(channelId);
    if (!channel) return;

    const messages = config.PROXIMITY_MESSAGES ?? {};
    const thresholds = Object.entries(messages)
        .map(([fraction, text]) => ({
            fraction: Number(fraction),
            text,
            threshold: Math.floor(Number(fraction) * maxDepth),
        }))
        .sort((a, b) => a.threshold - b.threshold);

    for (const entry of thresholds) {
        if (oldDepth < entry.threshold && newDepth >= entry.threshold) {
            await channel.send({ content: entry.text });
        }
    }
}

/**
 * Événement du Trou (saison 2) : profondeur collective, Camper Hunter.
 *
 * La profondeur est incrémentée ici (et non dans `valider-jeu`) pour pouvoir
 * détecter les franchissements de seuils de proximité sur le même appel.
 */
async function holeSeason(
    client,
    guildId,
    interaction,
    userDb,
    author,
    gameName,
    appid,
    firstUnlock,
) {
    const eventChannelId = await GuildConfigRepository.getChannel(
        interaction.guild.id,
        NEW_SALON.EVENT_TOWER,
    );

    const hole = await HoleRepository.findByGuildIdAndStarted(guildId);
    if (!hole) {
        return interaction.editReply({
            content: "Le Trou n'est pas ouvert pour le moment..",
        });
    }

    const season = hole.season;
    const config = SEASONS[String(season)];
    const messages = MESSAGE[String(season)];
    if (!config || !messages) {
        return interaction.editReply({
            content:
                "Le Trou de cette saison n'est pas configuré.. préviens un admin !",
        });
    }

    // Le Trou réutilise l'indice mensuel de la Tour (même saison), même si
    // cette dernière est terminée.
    const tower = await TowerRepository.findAnyByGuildIdAndSeason(
        guildId,
        season,
    );

    const bonuses = await computeGameBonuses({
        client,
        appid,
        firstUnlock,
        season,
        tower,
    });
    const { infoBonus, monthlyFields, matches } = bonuses;

    if (bonuses.bonusLog) {
        await createLogs(
            client,
            guildId,
            `🕳️ - Bonus validé`,
            bonuses.bonusLog,
            "",
            "#DC8514",
        );
    }

    await markMonthlyFieldsFound(
        client,
        eventChannelId,
        monthlyFields,
        matches,
    );

    const holeStat = await HoleStatsRepository.findByUserAndSeason(
        userDb,
        season,
    );
    if (!holeStat) {
        return interaction.editReply({
            content:
                "Tu dois d'abord t'inscrire à l'évènement (via `/tower inscription`) !",
        });
    }

    // Un bonus appliqué = une entrée dans les stats individuelles.
    if (bonuses.step > 1) {
        await HoleStatsRepository.addBonus(userDb, season);
    }

    // Progression collective (bornée à la profondeur du palier).
    const maxDepth = config.ETAGE_PAR_PALIER;
    const oldDepth = hole.currentDepth ?? 0;
    const newDepth = Math.min(oldDepth + bonuses.step, maxDepth);

    if (newDepth !== oldDepth) {
        await HoleRepository.incrementDepth(hole.id, bonuses.step, maxDepth);
    }

    await sendProximityMessages(
        client,
        eventChannelId,
        oldDepth,
        newDepth,
        maxDepth,
        config,
    );

    // Premier jeu jeté
    if (holeStat.nbValidatedGames === 1) {
        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): commence à creuser (profondeur ${newDepth}) ..`,
        });

        const descFirst = initDesc(messages.FIRST, gameName, author);
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descFirst,
                    "#6B4F2A",
                    `${displayDepth({ currentDepth: newDepth })} | ${randomJoke()}`,
                    infoBonus,
                ),
            ],
        });
    }

    // Le fond n'est pas encore atteint : simple descente
    if (newDepth < maxDepth) {
        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): profondeur ${newDepth} ..`,
        });

        const descDescente = initDesc(messages.DESCENTE, gameName, author);
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descDescente,
                    "#6B4F2A",
                    `${displayDepth({ currentDepth: newDepth })} | ${randomJoke()}`,
                    infoBonus,
                ),
            ],
        });
    }

    // Fond atteint : logique de boss
    const boss = await HoleRepository.findBoss(hole.id, season, 0);
    if (!boss) {
        logger.warn({
            prefix: "HOLE",
            message: `${author.user.tag}: boss du Trou introuvable ..`,
        });
        return interaction.editReply({
            content:
                "Aucun boss n'est défini pour le Trou.. préviens un admin !",
        });
    }

    // Révélation
    if (!boss.isDiscovered) {
        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): fond atteint, révélation de ${boss.name} ..`,
        });
        await HoleRepository.revealBoss(boss.id);
        await HoleStatsRepository.setCurrentBoss(userDb, season, boss.id);

        const images = getBossImages(boss, season, 0);
        const descBoss = initDesc(messages.BOSS.created, gameName, author);
        const imgBoss = new AttachmentBuilder(
            `data/img/event/hole/${images.alive}`,
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descBoss,
                    "#ff0000",
                    randomFooter(season),
                    infoBonus,
                ).setImage(`attachment://${images.alive}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply("Quelque chose bouge au fond du Trou..");
    }

    // Boss déjà vaincu (le Trou devrait être terminé)
    if (boss.hp <= 0) {
        const descDead = initDesc(
            messages.DEAD_BOSS,
            gameName,
            author,
            boss.name,
        );
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descDead,
                    "#ff0000",
                    `${displayDepth({ currentDepth: newDepth })} | ${randomJoke()}`,
                    infoBonus,
                ),
            ],
        });
    }

    // Boss vivant, le joueur rejoint le combat
    if (holeStat.currentBoss !== boss.id) {
        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): rejoint le combat contre ${boss.name} ..`,
        });
        await HoleStatsRepository.setCurrentBoss(userDb, season, boss.id);

        const images = getBossImages(boss, season, 0);
        const descJoin = initDesc(messages.JOIN_BOSS, gameName, author);
        const imgBoss = new AttachmentBuilder(
            `data/img/event/hole/${images.alive}`,
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descJoin,
                    "#ff0000",
                    randomFooter(season),
                    infoBonus,
                ).setImage(`attachment://${images.alive}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply(
            `Tu rejoins le combat contre ${boss.name} !`,
        );
    }

    // Dégâts
    const dmg = computeDamage({
        base: process.env.DAMAGE || config.DAMAGE,
        bonus: bonuses.dmgBonus,
    });
    await HoleStatsRepository.addDamage(userDb, season, dmg);

    const oldHp = boss.hp;
    const newHp = oldHp - dmg;
    boss.hp = newHp;
    await HoleRepository.patchBoss(boss.id, { hp: newHp });

    // Mort du boss
    if (newHp <= 0) {
        await HoleRepository.patchBoss(boss.id, { killedBy: userDb.id });

        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): tue ${boss.name}, fin du Trou ..`,
        });
        await endHole(client, season, guildId);

        const images = getBossImages(boss, season, 0);
        const descEnd = initDesc(messages.END, gameName, author);
        const imgBoss = new AttachmentBuilder(
            `data/img/event/hole/${images.dead}`,
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descEnd,
                    "#ff0000",
                    `${displayDepth({ currentDepth: newDepth })} | Le Trou est pacifié..`,
                    infoBonus,
                ).setImage(`attachment://${images.dead}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply("Le Trou est pacifié !");
    }

    logger.info({
        prefix: "HOLE",
        message: `${author.user.tag} 100% ${gameName} (${appid}): hit ${dmg} sur ${boss.name} ..`,
    });

    // non ephemeral si un palier de vie (25%, 50%, 75%) vient d'être franchi
    let ephemeral = true;
    let msgRatio = "";
    const thresholds = [
        { ratio: 0.75, msg: "Déjà **25%** de vie en moins !" },
        { ratio: 0.5, msg: "Encore la **moitié** !" },
        { ratio: 0.25, msg: "Plus que **25%** !!" },
    ];
    const crossed = thresholds.find(
        (t) => oldHp / boss.maxHp > t.ratio && newHp / boss.maxHp <= t.ratio,
    );
    if (crossed) {
        ephemeral = false;
        msgRatio = crossed.msg;
    }

    const descHit = initDesc(messages.HIT, gameName, author, boss.name);
    const embed = initEmbed(
        `🏆 ${gameName} terminé !`,
        `https://store.steampowered.com/app/${appid}/`,
        descHit,
        "#ff0000",
        randomFooter(season),
        infoBonus,
    );
    embed.addFields({
        name: `${boss.hp}/${boss.maxHp}`,
        value: `${displayHealth(boss)}`,
    });

    if (!ephemeral) {
        embed.addFields({
            name: "ℹ️ Information",
            value: msgRatio,
            inline: true,
        });
        await client.channels.cache.get(eventChannelId).send({
            embeds: [embed],
        });
        return interaction.editReply("Ton jet a porté ses fruits !");
    }

    return interaction.editReply({ embeds: [embed] });
}

module.exports = { holeSeason };
