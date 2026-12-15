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
const { AttachmentBuilder } = require("discord.js");
const { NEW_SALON } = require("../../constants");
const {
    GuildConfigRepository,
    TowerRepository,
    TowerStatsRepository,
} = require("../../../repositories");
const { initDesc, initEmbed, pickRandom } = require("../common/embedUtils");
const { getBossImage } = require("../common/bossImage");
const { addFeedEntry } = require("../common/eventFeed");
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
 * Construit l'embed d'un boss avec son panneau visuel dans l'état courant
 * (normal / verrouillé / vaincu).
 *
 * @returns {{ embed: object, file: import("discord.js").AttachmentBuilder | null }}
 */
function bossEmbedWithImage(
    boss,
    order,
    { title, url, desc, footer, color, infoBonus },
) {
    const image = getBossImage(boss, { event: "tower", order });
    const embed = initEmbed(title, url, desc, color, footer, infoBonus ?? {});

    if (!image.file) {
        logger.warn({
            prefix: "TOWER",
            message: `${boss.name}: panneau introuvable, embed envoyé sans image`,
        });
        return { embed, file: null };
    }

    embed.setImage(`attachment://${image.name}`);
    return {
        embed,
        file: new AttachmentBuilder(image.file),
    };
}

function randomFooter(bossIndex) {
    return pickRandom(MSG.BOSS[bossIndex].footer);
}

function randomHealDesc() {
    return pickRandom(MSG.HEAL);
}

/**
 * Écrit dans le feed l'ascension d'un joueur vers un étage.
 * N'échoue jamais : `addFeedEntry` gère ses propres erreurs.
 */
function logFloorEntry(client, guildId, author, floor) {
    return addFeedEntry(
        client,
        guildId,
        SEASON,
        "tower",
        `⬆️ **${author}** atteint l'étage **${floor}**`,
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

        await logFloorEntry(
            client,
            guildId,
            author,
            updatedTowerStat.currentFloor,
        );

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
        await logFloorEntry(
            client,
            guildId,
            author,
            updatedTowerStat.currentFloor,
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

        currentBoss.isDiscovered = true;
        const descBoss = initDesc(
            MSG.BOSS[currentBossIndex].created,
            gameName,
            author,
        );
        const footerBoss = randomFooter(currentBossIndex);
        const { embed, file } = bossEmbedWithImage(
            currentBoss,
            currentBossIndex,
            {
                title: `⚔️ Palier n°${currentBossIndex + 1} - ${currentBoss.name}`,
                url: `https://store.steampowered.com/app/${appid}/`,
                desc: descBoss,
                color: "#ff0000",
                footer: footerBoss,
                infoBonus,
            },
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [embed],
            files: file ? [file] : [],
        });
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `👁️ **${currentBoss.name}** apparaît au palier **${currentBossIndex + 1}**`,
        );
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

            await logFloorEntry(
                client,
                guildId,
                author,
                updatedTowerStat.currentFloor,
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

        const descRejointBoss = initDesc(
            MSG.JOIN_BOSS,
            gameName,
            author,
            currentBoss.name,
            currentBossIndex + 1,
        );
        const footerRejointBoss = randomFooter(currentBossIndex);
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
            SEASON,
            "tower",
            `🤝 **${author}** rejoint le combat contre **${currentBoss.name}**`,
        );

        return interaction.editReply({ embeds: [embed] });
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

        // Plus de message public : l'action va dans le feed épinglé.
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `🏥 **${author}** soigne **${currentBoss.name}** (+1 PV)`,
        );

        return interaction.editReply({ embeds: [embedHeal] });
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
    const baseDamage = Number(process.env.DAMAGE) || CONFIG.DAMAGE;
    const dmg = computeDamage({
        base: baseDamage,
        bonus: dmgBonus,
        weaknessMatch,
        criticalBonus,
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
    await TowerStatsRepository.addDamage(userDb, SEASON, totalDamage);

    const oldHp = currentBoss.hp;
    // Plancher à 0 : un boss mort ne doit jamais descendre en négatif.
    const newHp = Math.max(0, oldHp - totalDamage);
    currentBoss.hp = newHp;
    await TowerRepository.patchBoss(currentBoss.id, { hp: newHp });

    // Journal du feed : dégâts, coup critique, bouclier brisé, découvertes.
    // Les entrées de mort/fin sont écrites plus bas, dans leur branche.
    const hitSuffix = weaknessMatch ? " ⚡" : "";
    await addFeedEntry(
        client,
        guildId,
        SEASON,
        "tower",
        `⚔️ **${author}** inflige **${totalDamage}** dégâts à **${currentBoss.name}**${hitSuffix}`,
    );
    if (shield.broke) {
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `🛡️ **${author}** brise le bouclier de **${currentBoss.name}**`,
        );
    }
    if (weaknessRevealed) {
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `⚡ **${author}** révèle la faiblesse de **${currentBoss.name}**`,
        );
    }
    if (shieldRevealed) {
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `🛡️ **${author}** identifie le bouclier de **${currentBoss.name}**`,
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
        if (currentBossIndex + 1 >= CONFIG.NB_PALIERS) {
            logger.info({
                prefix: "TOWER",
                message: `${author.user.tag} 100% ${gameName} (${appid}): tue dernier boss, fin event ..`,
            });

            // L'entrée est écrite AVANT endSeason : la clôture déclenche un
            // rafraîchissement immédiat du feed, qui doit déjà la voir.
            await addFeedEntry(
                client,
                guildId,
                SEASON,
                "tower",
                `💀 **${author}** terrasse **${currentBoss.name}**`,
            );
            await endSeason(client, SEASON, guildId);

            const descEnd = initDesc(MSG.END, gameName, author);
            const { embed, file } = bossEmbedWithImage(
                currentBoss,
                currentBossIndex,
                {
                    title: `🏆 ${gameName} terminé !`,
                    url: `https://store.steampowered.com/app/${appid}/`,
                    desc: descEnd,
                    color: "#ff0000",
                    footer: "La Tour est enfin pacifiée..",
                    infoBonus,
                },
            );

            await client.channels.cache.get(eventChannelId).send({
                embeds: [embed],
                files: file ? [file] : [],
            });
            return interaction.editReply("C'est fini pour toi aussi !");
        }

        logger.info({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): tue le boss ${currentBoss.order}..`,
        });

        const descBossDead = initDesc(
            MSG.BOSS[currentBossIndex].killed,
            gameName,
            author,
        );
        const footerBossDead = randomFooter(currentBossIndex);
        const { embed, file } = bossEmbedWithImage(
            currentBoss,
            currentBossIndex,
            {
                title: `🏆 ${gameName} terminé !`,
                url: `https://store.steampowered.com/app/${appid}/`,
                desc: descBossDead,
                color: "#ff0000",
                footer: footerBossDead,
                infoBonus,
            },
        );

        await client.channels.cache.get(eventChannelId).send({
            embeds: [embed],
            files: file ? [file] : [],
        });
        await addFeedEntry(
            client,
            guildId,
            SEASON,
            "tower",
            `💀 **${author}** terrasse **${currentBoss.name}**`,
        );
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
            SEASON,
            "tower",
            `💔 **${currentBoss.name}** tombe sous les **${Math.round((newHp / currentBoss.maxHp) * 100)}%** de PV`,
        );
        return interaction.editReply({ embeds: [embed] });
    }

    return interaction.editReply({ embeds: [embed] });
}

module.exports = { seasonTwo };
