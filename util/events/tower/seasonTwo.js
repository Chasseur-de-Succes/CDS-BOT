const { AttachmentBuilder } = require("discord.js");
const { createLogs } = require("../../envoiMsg");
const {
    SEASONS,
    MESSAGE,
} = require("../../../data/event/tower/constants.json");
const {
    getRandomPrivateJokes,
    displayHealth,
    endSeason,
    healBoss,
} = require("./towerUtils");
const {
    TowerRepository,
    TowerStatsRepository,
} = require("../../../repositories");
const { initDesc, initEmbed, pickRandom } = require("../common/embedUtils");
const { addFeedEntry } = require("../common/eventFeed");
const { getBossThumbnail } = require("../common/bossImage");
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

function randomFooter(messages, bossIndex) {
    return pickRandom(messages.BOSS[bossIndex].footer);
}

function randomHealDesc(messages) {
    return pickRandom(messages.HEAL);
}

/**
 * Écrit dans le feed l'ascension d'un joueur vers un étage.
 * N'échoue jamais : `addFeedEntry` gère ses propres erreurs.
 */
function logFloorEntry(client, guildId, author, floor, gameName, season) {
    return addFeedEntry(
        client,
        guildId,
        season,
        "tower",
        `⬆️ **${author}** atteint l'étage **${floor}** avec **${gameName}**`,
    );
}

/**
 * Ajoute au embed les champs liés aux mécaniques de la saison 2
 * (faiblesse exploitée, progression du bouclier, bouclier brisé) ainsi que les
 * champs de découverte collective (première fois qu'une mécanique est trouvée).
 */
function addCombatFields(
    embed,
    { weaknessMatch, criticalBonus, shield, weaknessRevealed, shieldRevealed },
) {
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

    if (weaknessRevealed) {
        embed.addFields({
            name: "🔍 Faiblesse découverte !",
            value: "La faiblesse du boss est désormais révélée à tout le monde.",
            inline: true,
        });
    }

    if (shieldRevealed) {
        embed.addFields({
            name: "🔍 Bouclier identifié !",
            value: "La condition du bouclier est désormais révélée à tout le monde.",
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
    season = 2,
) {
    const config = SEASONS[String(season)];
    const messages = MESSAGE[String(season)];

    // Tour en cours + champs du mois + id du message épinglé
    const tower = await TowerRepository.findByGuildIdAndStarted(guildId);
    if (!tower) {
        // La Tour a été fermée pendant que le joueur choisissait son bouton.
        // On lève une erreur dédiée pour que `valider-jeu` annule la
        // validation déjà consommée.
        const error = new Error("La Tour vient de se terminer.");
        error.code = "TOWER_CLOSED";
        throw error;
    }

    // Bonus communs (jeu caché, genre/tag du mois, backlog) + métadonnées
    // Steam détaillées (nécessaires aux faiblesses/boucliers).
    const bonuses = await computeGameBonuses({
        client,
        appid,
        firstUnlock,
        season: season,
        tower,
        userDb,
        withDetails: true,
    });

    const {
        infoBonus,
        isHiddenApp,
        isMonthlyGenre,
        isMonthlyTag,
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

    // si tag/genre du mois, on maj le feed (l'indice y est intégré)
    await markMonthlyFieldsFound(client, guildId, season, matches);

    // Un bonus appliqué = une entrée dans les stats individuelles.
    if (bonuses.step > 1) {
        await TowerStatsRepository.addBonus(userDb, season);
    }

    // récup info tower de l'user
    let towerStat = await TowerStatsRepository.findByUserAndSeason(
        userDb,
        season,
    );

    // 1er étage franchi (1 jeu complété)
    if (towerStat.nbValidatedGames === 1) {
        const updatedTowerStat =
            await TowerStatsRepository.incrementCurrentFloor(
                userDb,
                season,
                step,
            );

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): étage ${updatedTowerStat.currentFloor} ..`,
        });

        await logFloorEntry(
            client,
            guildId,
            author,
            updatedTowerStat.currentFloor,
            gameName,
            season,
        );

        const descFirst = initDesc(messages.FIRST, gameName, author);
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
            (towerStat.currentFloor + i) % config.ETAGE_PAR_PALIER === 0;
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
                season,
                step,
            );

        const descEtage = initDesc(messages.ETAGE, gameName, author);
        await logFloorEntry(
            client,
            guildId,
            author,
            updatedTowerStat.currentFloor,
            gameName,
            season,
        );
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
    if ((towerStat.currentFloor + step) % config.ETAGE_PAR_PALIER === 0) {
        towerStat = await TowerStatsRepository.incrementCurrentFloor(
            userDb,
            season,
            step,
        );
    }

    const currentBossIndex =
        towerStat.currentFloor / config.ETAGE_PAR_PALIER - 1;
    // Récupère le boss pré-créé du palier (via la tour courante)
    const currentBoss = await TowerRepository.findBoss(
        tower.id,
        season,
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
            season,
            currentBoss.id,
        );

        currentBoss.isDiscovered = true;
        const descBoss = initDesc(
            messages.BOSS[currentBossIndex].created,
            gameName,
            author,
        );
        const footerBoss = randomFooter(messages, currentBossIndex);
        const embed = initEmbed(
            `⚔️ Palier n°${currentBossIndex + 1} - ${currentBoss.name}`,
            `https://store.steampowered.com/app/${appid}/`,
            descBoss,
            "#ff0000",
            footerBoss,
            infoBonus,
        );

        // Le boss apparaît dans le feed épinglé ; le joueur qui le révèle
        // reçoit le lore et l'image en éphémère, comme pour le Trou.
        const thumb = await getBossThumbnail(currentBoss, {
            event: "tower",
            order: currentBossIndex,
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
            "tower",
            `👁️ **${currentBoss.name}** apparaît au palier **${currentBossIndex + 1}** avec **${gameName}**`,
        );
        return interaction.editReply({ embeds: [embed], files });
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
                    season,
                    Math.max(step, 1),
                );
            // si step 0 et si jeu caché ou tag du mois, on monte d'un étage supplémentaire
            if (step === 0 && (isHiddenApp || isMonthlyGenre || isMonthlyTag)) {
                updatedTowerStat =
                    await TowerStatsRepository.incrementCurrentFloor(
                        userDb,
                        season,
                        1,
                    );
            }

            await logFloorEntry(
                client,
                guildId,
                author,
                updatedTowerStat.currentFloor,
                gameName,
                season,
            );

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
            season,
            currentBoss.id,
        );

        const descPalierBoss = initDesc(
            messages.BOSS[currentBossIndex].dead,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        const footerPalierBoss = randomFooter(messages, currentBossIndex);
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
            season,
            currentBoss.id,
        );

        const descRejointBoss = initDesc(
            messages.JOIN_BOSS,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        const footerRejointBoss = randomFooter(messages, currentBossIndex);
        const embed = initEmbed(
            `🏆 ${gameName} terminé !`,
            `https://store.steampowered.com/app/${appid}/`,
            descRejointBoss,
            "#ff0000",
            footerRejointBoss,
            infoBonus,
        );

        // Plus de message public : l'action va dans le feed épinglé.
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `🤝 **${author}** rejoint le combat contre **${currentBoss.name}** avec **${gameName}**`,
        );

        return interaction.editReply({ embeds: [embed] });
    }

    // si aucun tag ni genre du mois n'a été trouvé, il y a une petite chance
    // que le jeu soigne le boss au lieu de le blesser.
    // Chance de soin du boss (0 désactivable via HEAL_CHANCE=0)
    const healChanceEnv = parseFloat(process.env.HEAL_CHANCE);
    const HEAL_CHANCE = Number.isFinite(healChanceEnv)
        ? healChanceEnv
        : config.HEAL_CHANCE;
    const willAttemptHeal = !isHiddenApp && !isMonthlyGenre && !isMonthlyTag;
    const healTriggered = willAttemptHeal && Math.random() < HEAL_CHANCE;

    if (healTriggered) {
        await healBoss(currentBoss);

        const descHeal = initDesc(
            randomHealDesc(messages),
            gameName,
            author,
            currentBoss.name,
        );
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

        // Plus de message public : l'action va dans le feed épinglé.
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `🏥 **${author}** soigne **${currentBoss.name}** (+1 PV) avec **${gameName}**`,
        );

        return interaction.editReply({ embeds: [embedHeal] });
    }

    // Métadonnées de succès uniquement si la faiblesse/bouclier en a besoin.
    const achievementMetadata = needsAchievementMetadata(currentBoss)
        ? await fetchAchievementMetadata(client, appid, userDb.steamId)
        : null;

    // Faiblesse : coup critique si le jeu correspond.
    const criticalBonus = currentBoss.criticalBonus ?? 2;
    let weaknessMatch = matchesWeakness({
        weaknessType: currentBoss.weaknessType,
        weaknessValue: currentBoss.weaknessValue,
        metadata,
        achievementMetadata,
    });
    // DEV uniquement : force le coup critique pour tester la mécanique.
    if (process.env.DEV_FORCE_WEAKNESS === "true") {
        weaknessMatch = true;
    }

    // Bouclier collectif : progression (sans malus), bris éventuel.
    const shield = await applyShieldProgress({
        boss: currentBoss,
        shieldType: currentBoss.shieldType,
        shieldValue: currentBoss.shieldValue,
        metadata,
        achievementMetadata,
        // DEV uniquement : force la progression du bouclier.
        forceMatch: process.env.DEV_FORCE_SHIELD === "true",
        // Incrément atomique partagé par tous les joueurs.
        incrementShield: TowerRepository.incrementShield,
    });

    // Dégâts infligés
    const baseDamage = Number(process.env.DAMAGE) || config.DAMAGE;
    const dmg = computeDamage({
        base: baseDamage,
        bonus: dmgBonus,
        weaknessMatch,
        criticalBonus,
        multiplier: bonuses.dmgMultiplier,
    });

    // Découverte collective : le premier déclenchement révèle la mécanique à
    // tout le monde (UPDATE conditionnel, donc idempotent).
    const weaknessRevealed =
        weaknessMatch &&
        (await TowerRepository.markWeaknessDiscovered(currentBoss.id));
    const shieldRevealed =
        shield.matched &&
        (await TowerRepository.markShieldDiscovered(currentBoss.id));
    if (weaknessRevealed) currentBoss.weaknessDiscovered = true;
    if (shieldRevealed) currentBoss.shieldDiscovered = true;

    // On tape (dégâts du joueur + dégâts de bris de bouclier)
    const totalDamage = dmg + (shield.breakDamage ?? 0);

    // Le joueur gagne l'intégralité des dégâts appliqués au boss (bris inclus),
    // sinon le classement sous-compte systématiquement les bris de bouclier.
    await TowerStatsRepository.addDamage(userDb, season, totalDamage);

    // Dégâts appliqués atomiquement (verrou de ligne).
    const damageResult = await TowerRepository.damageBoss(
        currentBoss.id,
        totalDamage,
    );
    const oldHp = damageResult?.oldHp ?? currentBoss.hp;
    // Plancher à 0 : un boss mort ne doit jamais descendre en négatif.
    const newHp = damageResult?.newHp ?? Math.max(0, oldHp - totalDamage);
    currentBoss.hp = newHp;

    // Journal du feed : dégâts, coup critique, bouclier brisé, découvertes.
    // Les entrées de mort/fin sont écrites plus bas, dans leur branche.
    const hitSuffix = weaknessMatch ? " ⚡" : "";
    await addFeedEntry(
        client,
        guildId,
        season,
        "tower",
        `⚔️ **${author}** inflige **${totalDamage}** dégâts à **${currentBoss.name}** avec **${gameName}**${hitSuffix}`,
    );
    if (shield.broke) {
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `🛡️ **${author}** brise le bouclier de **${currentBoss.name}** avec **${gameName}**`,
        );
    }
    if (weaknessRevealed) {
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `⚡ **${author}** révèle la faiblesse de **${currentBoss.name}** avec **${gameName}**`,
        );
    }
    if (shieldRevealed) {
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `🛡️ **${author}** identifie le bouclier de **${currentBoss.name}** avec **${gameName}**`,
        );
    }

    // si mort du boss
    if (newHp <= 0) {
        currentBoss.killedBy = userDb.id;
        // Boss mort ⇒ tout est révélé, même si personne n'a trouvé.
        currentBoss.weaknessDiscovered = true;
        currentBoss.shieldDiscovered = true;
        await TowerRepository.patchBoss(currentBoss.id, {
            killedBy: userDb.id,
            weaknessDiscovered: true,
            shieldDiscovered: true,
        });

        // si dernier boss, fin de la saison
        if (currentBossIndex + 1 >= config.NB_PALIERS) {
            logger.info({
                prefix: "TOWER",
                message: `${author.user.tag} 100% ${gameName} (${appid}): tue dernier boss, fin event ..`,
            });

            // L'entrée est écrite AVANT endSeason : la clôture déclenche un
            // rafraîchissement immédiat du feed, qui doit déjà la voir.
            await addFeedEntry(
                client,
                guildId,
                season,
                "tower",
                `💀 **${author}** terrasse **${currentBoss.name}** avec **${gameName}**`,
            );
            const descEnd = initDesc(
                messages.END,
                gameName,
                author,
                currentBoss.name,
            );
            const embedEnd = initEmbed(
                `🏆 ${gameName} terminé !`,
                `https://store.steampowered.com/app/${appid}/`,
                descEnd,
                "#ff0000",
                randomFooter(messages, currentBossIndex),
                infoBonus,
            );
            await endSeason(client, season, guildId);
            return interaction.editReply({ embeds: [embedEnd] });
        }

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): tue le boss ${currentBoss.order}..`,
        });

        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `💀 **${author}** terrasse **${currentBoss.name}** avec **${gameName}**`,
        );
        const descKilled = initDesc(
            messages.BOSS[currentBossIndex].killed,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        return interaction.editReply({
            embeds: [
                initEmbed(
                    `💀 Palier n°${currentBossIndex + 1} - ${currentBoss.name} vaincu`,
                    `https://store.steampowered.com/app/${appid}/`,
                    descKilled,
                    "#ff0000",
                    randomFooter(messages, currentBossIndex),
                    infoBonus,
                ),
            ],
        });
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

    const descHit = initDesc(messages.HIT, gameName, author, currentBoss.name);
    const embed = initEmbed(
        `🏆 ${gameName} terminé !`,
        `https://store.steampowered.com/app/${appid}/`,
        descHit,
        "#ff0000",
        randomFooter(messages, currentBossIndex),
        infoBonus,
    );
    addCombatFields(embed, {
        weaknessMatch,
        criticalBonus,
        shield: {
            ...shield,
            threshold: currentBoss.shieldThreshold,
        },
        weaknessRevealed,
        shieldRevealed,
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
        // Plus de message public : le franchissement de seuil va dans le feed.
        await addFeedEntry(
            client,
            guildId,
            season,
            "tower",
            `💔 **${currentBoss.name}** tombe sous les **${Math.round((newHp / currentBoss.maxHp) * 100)}%** de PV`,
        );
        return interaction.editReply({ embeds: [embed] });
    }

    return interaction.editReply({ embeds: [embed] });
}

module.exports = { seasonTwo };
