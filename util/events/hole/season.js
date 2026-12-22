const { createLogs } = require("../../envoiMsg");
const { AttachmentBuilder } = require("discord.js");
const {
    SEASONS,
    MESSAGE,
    PRIVATE_JOKES,
} = require("../../../data/event/hole/constants.json");
const {
    HoleRepository,
    HoleStatsRepository,
    TowerRepository,
} = require("../../../repositories");
const HOLE_BOSSES = require("../../../data/event/hole/bosses");
const { initDesc, initEmbed, pickRandom } = require("../common/embedUtils");
const { addFeedEntry } = require("../common/eventFeed");
const { getBossThumbnail } = require("../common/bossImage");
const { displayHealth } = require("../common/health");
const {
    computeGameBonuses,
    markMonthlyFieldsFound,
} = require("../tower/gameBonuses");
const { computeDamage } = require("../tower/bossCombat");
const {
    displayDepth,
    getCrossedProximityThresholds,
    endHole,
} = require("./holeUtils");

function randomJoke() {
    return pickRandom(PRIVATE_JOKES);
}

function randomFooter(season) {
    return pickRandom(MESSAGE[String(season)].BOSS.footer);
}

/**
 * Écrit dans le feed les messages de proximité dont le seuil est franchi entre
 * l'ancienne et la nouvelle profondeur collective.
 */
async function addProximityFeedEntries(
    client,
    guildId,
    season,
    oldDepth,
    newDepth,
    maxDepth,
    config,
) {
    const crossed = getCrossedProximityThresholds(
        oldDepth,
        newDepth,
        maxDepth,
        config,
    );

    for (const entry of crossed) {
        await addFeedEntry(client, guildId, season, "hole", entry.text);
    }
}

/**
 * Événement du Trou (saison 2) : profondeur collective, Camper-Hunter.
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
    options = {},
) {
    const hole = await HoleRepository.findByGuildIdAndStarted(guildId);
    if (!hole) {
        // Trou fermé pendant le choix du joueur : on lève une erreur dédiée
        // pour que `valider-jeu` annule la validation déjà consommée.
        const error = new Error("Le Trou n'est pas ouvert pour le moment..");
        error.code = "HOLE_CLOSED";
        throw error;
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
        userDb,
    });
    const { infoBonus, matches } = bonuses;

    // Jeu jeté automatiquement (caca) : l'embed explique la raison.
    if (options.cacaReason) {
        infoBonus.cacaReason = options.cacaReason;
    }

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

    await markMonthlyFieldsFound(client, guildId, season, matches);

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

        await addFeedEntry(
            client,
            guildId,
            season,
            "hole",
            `🕳️ **${author}** a jeté **${gameName}**`,
        );
    }

    await addProximityFeedEntries(
        client,
        guildId,
        season,
        oldDepth,
        newDepth,
        maxDepth,
        config,
    );

    // Boss du Trou : récupéré ici pour que le soin de Camper-Hunter s'applique
    // même si c'est son tout premier jeu jeté (le Trou est collectif).
    const boss = await HoleRepository.findBoss(hole.id, season, 0);

    // Camper-Hunter est le boss : dès qu'il jette un jeu une fois le boss
    // révélé, il le soigne au lieu de l'attaquer.
    if (boss?.isDiscovered && boss.hp > 0) {
        const bossDef = (HOLE_BOSSES[String(season)] ?? []).find(
            (entry) => (entry.order ?? 0) === (boss.order ?? 0),
        );
        if (bossDef?.discordId && userDb.discordId === bossDef.discordId) {
            const oldHp = boss.hp;
            const newHp = Math.min(boss.maxHp, oldHp + 1);
            if (newHp !== oldHp) {
                await HoleRepository.patchBoss(boss.id, { hp: newHp });
            }
            boss.hp = newHp;

            logger.info({
                prefix: "HOLE",
                message: `${author.user.tag} 100% ${gameName} (${appid}): soigne ${boss.name} (${oldHp} -> ${newHp}) ..`,
            });

            const descHeal = initDesc(messages.HEAL, gameName, author);
            await createLogs(
                client,
                guildId,
                `🕳️ - Malus : soin du boss`,
                descHeal,
                "",
                "#00b7ff",
            );

            await addFeedEntry(
                client,
                guildId,
                season,
                "hole",
                `🏥 **${author}** soigne **${boss.name}** (+${newHp - oldHp} PV) avec **${gameName}**`,
            );

            const embedHeal = initEmbed(
                `🏥 ${boss.name} se soigne !`,
                `https://store.steampowered.com/app/${appid}/`,
                descHeal,
                "#00b7ff",
                randomFooter(season),
                infoBonus,
            );
            embedHeal.addFields({
                name: `${boss.hp}/${boss.maxHp}`,
                value: `${displayHealth(boss)}`,
            });

            return interaction.editReply({ embeds: [embedHeal] });
        }
    }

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

        boss.isDiscovered = true;
        const descBoss = initDesc(messages.BOSS.created, gameName, author);
        const embed = initEmbed(
            `🕳️ ${boss.name} apparaît !`,
            `https://store.steampowered.com/app/${appid}/`,
            descBoss,
            "#ff0000",
            randomFooter(season),
            infoBonus,
        );

        // Lore en éphémère pour le joueur qui atteint le fond : le feed épinglé
        // porte déjà la même scène pour tout le monde, aucun message en plus.
        const thumb = await getBossThumbnail(boss, {
            event: "hole",
            order: boss.order ?? 0,
        });
        const files = [];
        if (thumb.file) {
            files.push(new AttachmentBuilder(thumb.file, { name: thumb.name }));
            embed.setImage(`attachment://${thumb.name}`);
        }

        await addFeedEntry(
            client,
            guildId,
            season,
            "hole",
            `👁️ **${boss.name}** apparaît au fond du Trou avec **${gameName}**`,
        );
        return interaction.editReply({ embeds: [embed], files });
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

        const descJoin = initDesc(messages.JOIN_BOSS, gameName, author);
        const embed = initEmbed(
            `🏆 ${gameName} terminé !`,
            `https://store.steampowered.com/app/${appid}/`,
            descJoin,
            "#ff0000",
            randomFooter(season),
            infoBonus,
        );

        // Plus de message public : l'action va dans le feed épinglé.
        await addFeedEntry(
            client,
            guildId,
            season,
            "hole",
            `🤝 **${author}** rejoint le combat contre **${boss.name}** avec **${gameName}**`,
        );

        return interaction.editReply({ embeds: [embed] });
    }

    // Dégâts
    const dmg = computeDamage({
        base: Number(process.env.DAMAGE) || config.DAMAGE,
        bonus: bonuses.dmgBonus,
        multiplier: bonuses.dmgMultiplier,
    });
    await HoleStatsRepository.addDamage(userDb, season, dmg);

    // Dégâts appliqués atomiquement (verrou de ligne).
    const damageResult = await HoleRepository.damageBoss(boss.id, dmg);
    const oldHp = damageResult?.oldHp ?? boss.hp;
    // Plancher à 0 : un boss mort ne doit jamais descendre en négatif.
    const newHp = damageResult?.newHp ?? Math.max(0, oldHp - dmg);
    boss.hp = newHp;

    // Journal du feed : les entrées de mort/fin sont écrites dans leur branche.
    await addFeedEntry(
        client,
        guildId,
        season,
        "hole",
        `⚔️ **${author}** inflige **${dmg}** dégâts à **${boss.name}** avec **${gameName}**`,
    );

    // Mort du boss
    if (newHp <= 0) {
        await HoleRepository.patchBoss(boss.id, { killedBy: userDb.id });

        logger.info({
            prefix: "HOLE",
            message: `${author.user.tag} 100% ${gameName} (${appid}): tue ${boss.name}, fin du Trou ..`,
        });

        // L'entrée est écrite AVANT endHole : la clôture rafraîchit le feed
        // immédiatement, il doit donc déjà la voir.
        await addFeedEntry(
            client,
            guildId,
            season,
            "hole",
            `💀 **${author}** terrasse **${boss.name}** avec **${gameName}**`,
        );

        // L'épilogue (`BOSS.killed`) est affiché dans l'embed du feed, juste
        // au-dessus des dernières actions : aucun message n'est envoyé en plus.
        await endHole(client, season, guildId);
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
        // Plus de message public : le franchissement de seuil va dans le feed.
        await addFeedEntry(
            client,
            guildId,
            season,
            "hole",
            `💔 **${boss.name}** tombe sous les **${Math.round((newHp / boss.maxHp) * 100)}%** de PV`,
        );
        return interaction.editReply({ embeds: [embed] });
    }

    return interaction.editReply({ embeds: [embed] });
}

module.exports = { holeSeason };
