const { createLogs } = require("../../envoiMsg");
const {
    SEASONS,
    MESSAGE,
} = require("../../../data/event/tower/constants.json");
const BOSSES = require("../../../data/event/tower/bosses")[2];
const {
    getRandomPrivateJokes,
    displayHealth,
    endSeason,
    healBoss,
} = require("./towerUtils");
const { AttachmentBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const {
    GuildConfigRepository,
    TowerRepository,
    TowerStatsRepository,
} = require("../../../repositories");
const { initDesc, initEmbed, pickRandom } = require("../common/embedUtils");
const {
    computeGameBonuses,
    markMonthlyFieldsFound,
    fetchAchievementMetadata,
} = require("./gameBonuses");
const {
    computeDamage,
    matchesWeakness,
    applyShieldProgress,
} = require("./bossCombat");

const SEASON = 2;
const CONFIG = SEASONS[String(SEASON)];
const MSG = MESSAGE[String(SEASON)];

// Faiblesses/boucliers qui nécessitent des métadonnées de succès.
const WEAKNESS_NEEDS_ACHIEVEMENTS = new Set([
    "RARE_ACHIEVEMENT",
    "ACHIEVEMENT",
]);
const SHIELD_NEEDS_ACHIEVEMENTS = new Set([
    "RARE_ACHIEVEMENT_COUNT",
    "ACHIEVEMENT_WORD_COUNT",
    "ACHIEVEMENT_HOUR_COUNT",
]);

function needsAchievementMetadata(boss) {
    return (
        WEAKNESS_NEEDS_ACHIEVEMENTS.has(boss?.weaknessType) ||
        SHIELD_NEEDS_ACHIEVEMENTS.has(boss?.shieldType)
    );
}

/**
 * Résout les images d'un boss S2 via son slug (repli sur l'ordre).
 */
function getBossImages(boss, order) {
    const definition =
        BOSSES.find((entry) => entry.slug === boss?.slug) ?? BOSSES[order];
    return definition?.images ?? {};
}

function randomFooter(bossIndex) {
    return pickRandom(MSG.BOSS[bossIndex].footer);
}

function randomHealDesc() {
    return pickRandom(MSG.HEAL);
}

/**
 * Ajoute au embed les champs liés aux mécaniques de la saison 2
 * (faiblesse exploitée, progression du bouclier, bouclier brisé).
 */
function addCombatFields(embed, { weaknessMatch, criticalBonus, shield }) {
    if (weaknessMatch) {
        embed.addFields({
            name: "⚡ Faiblesse exploitée !",
            value: `Coup critique : **+${criticalBonus}** dégâts`,
            inline: true,
        });
    }

    if (shield?.broke) {
        embed.addFields({
            name: "🛡️ Bouclier brisé !",
            value: `Le bouclier tombe : **-${shield.breakDamage}** PV`,
            inline: true,
        });
    } else if (shield?.matched && shield.shieldActive) {
        embed.addFields({
            name: "🛡️ Bouclier",
            value: `Progression : **${shield.shieldCurrent}**/${shield.threshold}`,
            inline: true,
        });
    }
}

async function seasonTwo(
    client,
    guildId,
    interaction,
    userDb,
    author,
    gameName,
    appid,
    firstUnlock,
) {
    // Récupération du channel de l'event
    const eventChannelId = await GuildConfigRepository.getChannel(
        interaction.guild.id,
        NEW_SALON.EVENT_TOWER,
    );

    // Tour en cours + champs du mois + id du message épinglé
    const tower = await TowerRepository.findByGuildIdAndStarted(guildId);

    // Bonus communs (jeu caché, genre/tag du mois, backlog) + métadonnées
    // Steam détaillées (nécessaires aux faiblesses/boucliers).
    const bonuses = await computeGameBonuses({
        client,
        appid,
        firstUnlock,
        season: SEASON,
        tower,
        withDetails: true,
    });

    const {
        infoBonus,
        isHiddenApp,
        isMonthlyGenre,
        isMonthlyTag,
        monthlyFields,
        matches,
        metadata,
    } = bonuses;
    let step = bonuses.step;
    const dmgBonus = bonuses.dmgBonus;

    if (bonuses.bonusLog) {
        await createLogs(
            client,
            guildId,
            `🗼 - Bonus validé`,
            bonuses.bonusLog,
            "",
            "#DC8514",
        );
    }

    // si tag/genre du mois, on maj le message "indice"
    await markMonthlyFieldsFound(
        client,
        eventChannelId,
        monthlyFields,
        matches,
    );

    // récup info tower de l'user
    let towerStat = await TowerStatsRepository.findByUserAndSeason(
        userDb,
        SEASON,
    );

    // 1er étage franchi (1 jeu complété)
    if (towerStat.nbValidatedGames === 1) {
        const updatedTowerStat =
            await TowerStatsRepository.incrementCurrentFloor(
                userDb,
                SEASON,
                step,
            );

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): étage ${updatedTowerStat.currentFloor} ..`,
        });

        const descFirst = initDesc(MSG.FIRST, gameName, author);
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descFirst,
                    "#1cff00",
                    `Étage ${updatedTowerStat.currentFloor}/?? | ${getRandomPrivateJokes()}`,
                    infoBonus,
                ),
            ],
        });
    }

    // Vérifier si l'utilisateur atteint un nouveau palier
    let isPalierAtteint = false;
    for (let i = 0; i <= step; i++) {
        isPalierAtteint |=
            (towerStat.currentFloor + i) % CONFIG.ETAGE_PAR_PALIER === 0;
        if (isPalierAtteint) {
            step = i;
            break;
        }
    }

    // Si l'utilisateur n'est pas encore arrivé à un palier (boss)
    if (!isPalierAtteint) {
        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): étage++ ..`,
        });
        const updatedTowerStat =
            await TowerStatsRepository.incrementCurrentFloor(
                userDb,
                SEASON,
                step,
            );

        const descEtage = initDesc(MSG.ETAGE, gameName, author);
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descEtage,
                    "#1cff00",
                    `Étage ${updatedTowerStat.currentFloor}/??  | ${getRandomPrivateJokes()}`,
                    infoBonus,
                ),
            ],
        });
    }

    // dans le cas où on arrive à un palier, on incrémente d'abord l'étage courant
    if ((towerStat.currentFloor + step) % CONFIG.ETAGE_PAR_PALIER === 0) {
        towerStat = await TowerStatsRepository.incrementCurrentFloor(
            userDb,
            SEASON,
            step,
        );
    }

    const currentBossIndex =
        towerStat.currentFloor / CONFIG.ETAGE_PAR_PALIER - 1;
    // Récupère le boss pré-créé du palier (via la tour courante)
    const currentBoss = await TowerRepository.findBoss(
        tower.id,
        SEASON,
        currentBossIndex,
    );
    if (!currentBoss) {
        logger.warn({
            prefix: "TOWER",
            message: `${author.user.tag}: boss introuvable pour le palier ${currentBossIndex} ..`,
        });
        return interaction.editReply({
            content:
                "Aucun boss n'est défini pour ce palier.. préviens un admin !",
        });
    }

    // si le boss du palier n'est pas encore révélé, on le révèle
    if (!currentBoss.isDiscovered) {
        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): arrivé palier, révélation boss ${currentBossIndex}..`,
        });
        await TowerRepository.revealBoss(currentBoss.id);
        await TowerStatsRepository.setCurrentBoss(
            userDb,
            SEASON,
            currentBoss.id,
        );

        const images = getBossImages(currentBoss, currentBossIndex);
        const descBoss = initDesc(
            MSG.BOSS[currentBossIndex].created,
            gameName,
            author,
        );
        const imgBoss = new AttachmentBuilder(
            `data/img/event/tower/${images.alive}`,
        );
        const footerBoss = randomFooter(currentBossIndex);

        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `⚔️ Palier n°${currentBossIndex + 1} - ${currentBoss.name}`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descBoss,
                    "#ff0000",
                    footerBoss,
                    infoBonus,
                ).setImage(`attachment://${images.alive}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply("Le boss arrive !");
    }

    // si boss du palier mort
    if (currentBoss.hp <= 0) {
        // mais qu'on est déjà à ce palier
        if (towerStat.currentBoss === currentBoss.id) {
            logger.info({
                prefix: "TOWER",
                message: `${author.user.tag} 100% ${gameName} (${appid}): etage++ car boss mort ..`,
            });
            let updatedTowerStat =
                await TowerStatsRepository.incrementCurrentFloor(
                    userDb,
                    SEASON,
                    Math.max(step, 1),
                );
            // si step 0 et si jeu caché ou tag du mois, on monte d'un étage supplémentaire
            if (step === 0 && (isHiddenApp || isMonthlyGenre || isMonthlyTag)) {
                updatedTowerStat =
                    await TowerStatsRepository.incrementCurrentFloor(
                        userDb,
                        SEASON,
                        1,
                    );
            }

            return interaction.editReply({
                embeds: [
                    initEmbed(
                        `🏆 ${gameName} terminé !`,
                        `https://store.steampowered.com/app/${appid}/`,
                        `${currentBoss.name} étant déjà vaincu, tu continues ton ascension !`,
                        "#1cff00",
                        `Étage ${updatedTowerStat.currentFloor}/?? | ${getRandomPrivateJokes()}`,
                        infoBonus,
                    ),
                ],
            });
        }

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): arrivé palier, boss mort ..`,
        });
        await TowerStatsRepository.setCurrentBoss(
            userDb,
            SEASON,
            currentBoss.id,
        );

        const descPalierBoss = initDesc(
            MSG.DEAD_BOSS,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        const footerPalierBoss = randomFooter(currentBossIndex);
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descPalierBoss,
                    "#ff0000",
                    footerPalierBoss,
                    infoBonus,
                ),
            ],
        });
    }

    // boss vivant et utilisateur vient d'arriver
    if (towerStat.currentBoss !== currentBoss.id) {
        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): arrivé palier, rejoint combat(${currentBoss.order}) ..`,
        });
        await TowerStatsRepository.setCurrentBoss(
            userDb,
            SEASON,
            currentBoss.id,
        );

        const images = getBossImages(currentBoss, currentBossIndex);
        const descRejointBoss = initDesc(
            MSG.JOIN_BOSS,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        const footerRejointBoss = randomFooter(currentBossIndex);
        const imgBoss = new AttachmentBuilder(
            `data/img/event/tower/${images.alive}`,
        );
        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descRejointBoss,
                    "#ff0000",
                    footerRejointBoss,
                    infoBonus,
                ).setImage(`attachment://${images.alive}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply(
            "Tu as rejoint le combat contre le boss !",
        );
    }

    // si aucun tag ni genre du mois n'a été trouvé, il y a une petite chance
    // que le jeu soigne le boss au lieu de le blesser.
    // Chance de soin du boss (0 désactivable via HEAL_CHANCE=0)
    const healChanceEnv = parseFloat(process.env.HEAL_CHANCE);
    const HEAL_CHANCE = Number.isFinite(healChanceEnv)
        ? healChanceEnv
        : CONFIG.HEAL_CHANCE;
    const willAttemptHeal = !isHiddenApp && !isMonthlyGenre && !isMonthlyTag;
    const healTriggered = willAttemptHeal && Math.random() < HEAL_CHANCE;

    if (healTriggered) {
        await healBoss(currentBoss);

        const descHeal = randomHealDesc();
        await createLogs(
            client,
            guildId,
            `🗼 - Malus : soin du boss`,
            descHeal,
            "",
            "#5DADE2",
        );

        const embedHeal = initEmbed(
            `🏥 Pas de chance...`,
            `https://store.steampowered.com/app/${appid}/`,
            descHeal,
            "#00b7ff",
            `Le boss récupère des forces...`,
            {},
        );
        embedHeal.addFields({
            name: `${currentBoss.hp}/${currentBoss.maxHp}`,
            value: `${displayHealth(currentBoss)}`,
        });

        await client.channels.cache
            .get(eventChannelId)
            .send({ embeds: [embedHeal] });

        return interaction.editReply(
            "Ton jeu a involontairement soigné le boss !",
        );
    }

    // Métadonnées de succès uniquement si la faiblesse/bouclier en a besoin.
    const achievementMetadata = needsAchievementMetadata(currentBoss)
        ? await fetchAchievementMetadata(client, appid, userDb.steamId)
        : null;

    // Faiblesse : coup critique si le jeu correspond.
    const criticalBonus = currentBoss.criticalBonus ?? 2;
    const weaknessMatch = matchesWeakness({
        weaknessType: currentBoss.weaknessType,
        weaknessValue: currentBoss.weaknessValue,
        metadata,
        achievementMetadata,
    });

    // Bouclier collectif : progression (sans malus), bris éventuel.
    const shield = await applyShieldProgress({
        boss: currentBoss,
        shieldType: currentBoss.shieldType,
        shieldValue: currentBoss.shieldValue,
        metadata,
        achievementMetadata,
    });

    // Dégâts infligés
    const baseDamage = process.env.DAMAGE || CONFIG.DAMAGE;
    const dmg = computeDamage({
        base: baseDamage,
        bonus: dmgBonus,
        weaknessMatch,
        criticalBonus,
    });

    // Le joueur gagne les dégâts qu'il a lui-même infligés (hors bonus de bouclier).
    await TowerStatsRepository.addDamage(userDb, SEASON, dmg);

    // On tape (dégâts du joueur + dégâts de bris de bouclier)
    const totalDamage = dmg + (shield.breakDamage ?? 0);
    const oldHp = currentBoss.hp;
    const newHp = oldHp - totalDamage;
    currentBoss.hp = newHp;
    await TowerRepository.patchBoss(currentBoss.id, { hp: newHp });

    // si mort du boss
    if (newHp <= 0) {
        currentBoss.killedBy = userDb.id;
        await TowerRepository.patchBoss(currentBoss.id, {
            killedBy: userDb.id,
        });

        // si dernier boss, fin de la saison
        if (currentBossIndex + 1 >= CONFIG.NB_PALIERS) {
            logger.info({
                prefix: "TOWER",
                message: `${author.user.tag} 100% ${gameName} (${appid}): tue dernier boss, fin event ..`,
            });
            await endSeason(client, SEASON, guildId);

            const images = getBossImages(currentBoss, currentBossIndex);
            const descEnd = initDesc(MSG.END, gameName, author);
            const imgBoss = new AttachmentBuilder(
                `data/img/event/tower/${images.dead}`,
            );

            await client.channels.cache.get(eventChannelId).send({
                embeds: [
                    initEmbed(
                        `🏆 ${gameName} terminé !`,
                        `https://store.steampowered.com/app/${appid}/`,
                        descEnd,
                        "#ff0000",
                        "La Tour est enfin pacifiée..",
                        infoBonus,
                    ).setImage(`attachment://${images.dead}`),
                ],
                files: [imgBoss],
            });
            return interaction.editReply("C'est fini pour toi aussi !");
        }

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): tue le boss ${currentBoss.order}..`,
        });

        const images = getBossImages(currentBoss, currentBossIndex);
        const descBossDead = initDesc(
            MSG.BOSS[currentBossIndex].killed,
            gameName,
            author,
        );
        const footerBossDead = randomFooter(currentBossIndex);
        const imgBoss = new AttachmentBuilder(
            `data/img/event/tower/${images.dead}`,
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [
                initEmbed(
                    `🏆 ${gameName} terminé !`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descBossDead,
                    "#ff0000",
                    footerBossDead,
                    infoBonus,
                ).setImage(`attachment://${images.dead}`),
            ],
            files: [imgBoss],
        });
        return interaction.editReply("Tu as vaincu le boss !");
    }

    logger.info({
        prefix: "TOWER",
        message: `${author.user.tag} 100% ${gameName} (${appid}): hit ${totalDamage}..`,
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
        (t) =>
            oldHp / currentBoss.maxHp > t.ratio &&
            newHp / currentBoss.maxHp <= t.ratio,
    );
    if (crossed) {
        ephemeral = false;
        msgRatio = crossed.msg;
    }

    const descHit = initDesc(MSG.HIT, gameName, author, currentBoss.name);
    const embed = initEmbed(
        `🏆 ${gameName} terminé !`,
        `https://store.steampowered.com/app/${appid}/`,
        descHit,
        "#ff0000",
        randomFooter(currentBossIndex),
        infoBonus,
    );
    addCombatFields(embed, {
        weaknessMatch,
        criticalBonus,
        shield: {
            ...shield,
            threshold: currentBoss.shieldThreshold,
        },
    });
    embed.addFields({
        name: `${currentBoss.hp}/${currentBoss.maxHp}`,
        value: `${displayHealth(currentBoss)}`,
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
        return interaction.editReply("Ton attaque a porté ses fruits !");
    }

    return interaction.editReply({ embeds: [embed] });
}

module.exports = { seasonTwo };
