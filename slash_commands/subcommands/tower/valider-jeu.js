const {
    createError,
    createEmbed,
    createLogs,
} = require("../../../util/envoiMsg");
const {
    ASCII_NOT_100,
    SEASONS,
} = require("../../../data/event/tower/constants.json");
const { NEW_SALON } = require("../../../util/constants");
const { seasonOne } = require("../../../util/events/tower/season");
const { seasonTwo } = require("../../../util/events/tower/seasonTwo");
const { holeSeason } = require("../../../util/events/hole/season");
const {
    getCacaThresholds,
    isCacaGame,
    describeCacaReason,
} = require("../../../util/events/hole/caca");
const {
    resolveValidationRoute,
} = require("../../../util/events/validationRoute");
const {
    UserRepository,
    GameRepository,
    GuildConfigRepository,
    TowerRepository,
    TowerStatsRepository,
    HoleRepository,
    HoleStatsRepository,
    StalkerBonusRepository,
} = require("../../../repositories");
const {
    EmbedBuilder,
    MessageFlags,
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ComponentType,
} = require("discord.js");

const validerJeu = async (interaction, options) => {
    const guildId = interaction.guildId;
    let appid = options.getInteger("appid");
    appid = !appid ? options.get("jeu")?.value : appid;

    const author = interaction.member;
    const client = interaction.client;

    // DEV uniquement : ignore la validation Steam (100 %, date de fin) et
    // autorise à réutiliser un même jeu. À ne jamais activer en production.
    const devSkipSteam = process.env.DEV_SKIP_STEAM === "true";

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Récupérer l'utilisateur
    const userDb = await UserRepository.findByDiscordUser(interaction.user);
    if (!userDb) {
        return await interaction.editReply({
            embeds: [
                createError(
                    `${author.user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
                ),
            ],
        });
    }

    // Récupération du channel de l'event
    const eventChannelId = await GuildConfigRepository.getChannel(
        guildId,
        NEW_SALON.EVENT_TOWER,
    );
    if (!eventChannelId) {
        return interaction.editReply({
            content: `Aucun salon de l'évènement tower n'a été trouvé.`,
        });
    }

    // Test si le salon de l'interaction est celui de l'événement
    if (interaction.channelId !== eventChannelId) {
        return await interaction.editReply({
            embeds: [
                createError(
                    `Tu dois valider ton jeu dans le salon <#${eventChannelId}> !`,
                ),
            ],
        });
    }

    // Saison : Tour en cours ou Trou en cours (la Tour peut être terminée).
    const [currentTower, currentHole] = await Promise.all([
        TowerRepository.findCurrentSeason(guildId),
        HoleRepository.findCurrentSeason(guildId),
    ]);
    const season = currentTower?.season ?? currentHole?.season;
    if (typeof season === "undefined") {
        logger.info(".. évènement tower pas encore commencé");
        return await interaction.editReply({
            embeds: [createError("L'évènement n'a pas encore commencé..")],
        });
    }

    // si pas encore inscrit (Tour), et inscription couplée au Trou (S2+)
    const userFound = await TowerStatsRepository.hasUserAndSeason(
        userDb,
        season,
    );
    if (!userFound) {
        return await interaction.editReply({
            embeds: [
                createError(
                    "Tu dois d'abord t'inscrire à l'évènement (via `/tower inscription`) !",
                ),
            ],
        });
    }
    if (season >= 2) {
        await HoleStatsRepository.ensureForUser(userDb, season);
    }

    // appid doit être tjs présent
    if (!appid) {
        return await interaction.editReply({
            embeds: [
                createError(
                    "Tu dois spécifier au moins un appID ou chercher le jeu que tu as complété",
                ),
            ],
        });
    }

    // État des deux événements
    const towerBossAlive = currentTower
        ? !(await TowerRepository.isAllBossDead(season))
        : false;
    const hole = await HoleRepository.findByGuildIdAndStarted(guildId);
    const holeBossAlive = hole
        ? !(await HoleRepository.isAllBossDead(hole.id, season))
        : false;
    const tourAvailable = !!currentTower && towerBossAlive;
    const holeAvailable = !!hole && holeBossAlive;

    if (!tourAvailable && !holeAvailable) {
        logger.info(".. tous les boss (Tour et Trou) sont DEAD ..");
        return await interaction.editReply({
            content: "L'évènement est terminé ! Revenez peut être plus tard..",
        });
    }

    // récupération des infos des succès sur le jeu sélectionné via Steam
    const steamId = userDb.steamId;
    const eventStart = currentTower?.start ?? hole?.start;
    const steamResult = devSkipSteam
        ? {
              gameName: (await GameRepository.findByAppid(appid))?.name,
              hasAllAchievements: true,
              finishedAfterStart: true,
              firstUnlock: null,
          }
        : await client.hasAllAchievementsAfterDate(steamId, appid, eventStart);

    let {
        error,
        noAchievements,
        gameName,
        hasAllAchievements,
        firstUnlock,
        finishedAfterStart,
    } = steamResult;

    // Le nom peut manquer (mode DEV_SKIP_STEAM, jeu absent de la base, réponse
    // Steam incomplète) : on le récupère via appdetails. Le résultat est
    // généralement déjà en cache depuis l'autocomplete.
    let appBasic = null;
    if (!gameName) {
        appBasic = await client.getAppBasic(appid);
        gameName = appBasic?.name ?? `Jeu ${appid}`;
    }

    if (devSkipSteam) {
        logger.warn(
            `.. DEV_SKIP_STEAM actif : validation Steam ignorée pour ${appid} (${gameName})`,
        );
    }

    if (error) {
        logger.warn(
            `.. erreur lors de la recherche de succès pour l'appid ${appid} :\n${error}`,
        );
        return await interaction.editReply({
            content: `${gameName} (${appid}) n'est pas dans ta bibliothèque ou n'a pas de succès..`,
        });
    }

    if (noAchievements) {
        logger.warn(`.. ${noAchievements}`);
        return await interaction.editReply({
            content: `${gameName} (${appid}) n'a même pas de succès..`,
        });
    }

    // Unicité croisée : un jeu ne peut être validé qu'une fois, Tour ou Trou.
    const alreadyTower = await TowerStatsRepository.hasCompletedGames(
        userDb,
        season,
        appid,
    );
    const alreadyHole =
        season >= 2
            ? await HoleStatsRepository.hasCompletedGames(userDb, season, appid)
            : false;
    if (!devSkipSteam && (alreadyTower || alreadyHole)) {
        logger.warn({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): déjà fait ..`,
        });
        return await interaction.editReply({
            content: `Tu as déjà utilisé ${gameName}.. ce n'est pas très efficace.`,
        });
    }

    if (!hasAllAchievements) {
        return interaction.editReply({
            embeds: [
                createEmbed({
                    title: `🛑 Tu n'as pas encore complété ${gameName}..`,
                    url: `https://store.steampowered.com/app/${appid}/`,
                    desc: `Il semblerait que tu n'es pas eu tous les succès de **${gameName}**..
${ASCII_NOT_100}`,
                    color: "#0019ff",
                    footer: {
                        text: "C'est une erreur ? Oups.. contacte un admin !",
                    },
                }),
            ],
        });
    }

    if (!finishedAfterStart) {
        logger.warn({
            prefix: "TOWER",
            message: `${author.user.tag} 100% ${gameName} (${appid}): avant le début de l'event ..`,
        });
        return await interaction.editReply({
            content: `Tu as terminé ${gameName} **avant** le début de l'évènement.. Celui-ci ne peut être pris en compte.`,
        });
    }

    // Détection « caca » (saison 2+ uniquement). Elle reste active en mode
    // DEV_SKIP_STEAM pour pouvoir tester le routage automatique vers le Trou.
    let caca = null;
    let cacaReason = null;
    if (season >= 2) {
        const thresholds = getCacaThresholds(season);
        const [playtime, appDetails] = await Promise.all([
            client.getPlaytime(steamId, appid),
            client.getAppDetails(appid),
        ]);
        const nbAchievements =
            appDetails?.body?.[appid]?.data?.achievements?.total ?? 0;
        const playtimeMinutes = playtime?.playtimeMinutes;
        caca = isCacaGame({
            nbAchievements,
            playtimeMinutes,
            ...thresholds,
        });
        if (caca === true) {
            cacaReason = describeCacaReason({
                nbAchievements,
                playtimeMinutes,
                ...thresholds,
            });
        }
    }

    const logValidation = (target) =>
        createLogs(
            client,
            guildId,
            target === "hole"
                ? `🕳️ TROU [${season}] : Nouveau jeu validé`
                : `🗼 TOWER [${season}] : Nouveau jeu validé`,
            `${author} vient de valider **${gameName}** (${appid}) !`,
            "",
            target === "hole" ? "#6B4F2A" : "#DC8514",
        );

    // Ajoute le jeu en base s'il n'y est pas encore (jeu trouvé via Steam).
    // Volontairement non bloquant : la validation ne doit ni attendre ni
    // échouer à cause de cette écriture.
    const ensureGameInDb = async () => {
        try {
            const basic = appBasic ?? (await client.getAppBasic(appid));
            await GameRepository.insertIfMissing({
                appid,
                name: basic?.name ?? gameName,
                type: basic?.type ?? "game",
                hasAchievements: !devSkipSteam,
            });
        } catch (err) {
            logger.warn(
                `.. impossible d'ajouter le jeu ${appid} en base : ${err.message ?? err}`,
            );
        }
    };

    const validateTower = async (replyInteraction) => {
        // Saison 0 : obsolète depuis le passage à PostGre
        if (season === 0) {
            return replyInteraction.editReply({
                embeds: [
                    new EmbedBuilder()
                        .setTitle("🏆 Saison 0")
                        .setDescription(
                            "Cette saison ne fonctionne plus actuellement !",
                        )
                        .setColor("#ff0000"),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }

        // Dernière vérification avant de consommer le jeu : la Tour a pu être
        // fermée pendant les 60 s du collector.
        const stillOpen = await TowerRepository.findCurrentSeason(guildId);
        if (!stillOpen) {
            return replyInteraction.editReply({
                content:
                    "La Tour vient de se terminer : ton jeu n'a pas été consommé.",
            });
        }

        await TowerStatsRepository.completeGames(userDb, season, appid);
        try {
            ensureGameInDb();
            const result =
                season === 1
                    ? await seasonOne(
                          client,
                          guildId,
                          replyInteraction,
                          userDb,
                          author,
                          gameName,
                          appid,
                          firstUnlock,
                      )
                    : await seasonTwo(
                          client,
                          guildId,
                          replyInteraction,
                          userDb,
                          author,
                          gameName,
                          appid,
                          firstUnlock,
                          season,
                      );
            await logValidation("tower").catch(() => {});
            return result;
        } catch (err) {
            await TowerStatsRepository.rollbackGame(
                userDb,
                season,
                appid,
            ).catch(() => {});
            await StalkerBonusRepository.release({
                season,
                appid,
                userId: userDb.id,
            }).catch(() => {});
            logger.error({
                prefix: "TOWER",
                message: `validation annulée (${appid}) : ${err.message ?? err}`,
            });
            return replyInteraction.editReply({
                content:
                    err.code === "TOWER_CLOSED"
                        ? "La Tour vient de se terminer : ton jeu n'a pas été consommé."
                        : "Une erreur est survenue : ton jeu n'a pas été consommé. Réessaie.",
            });
        }
    };

    const validateHole = async (replyInteraction, cacaReason = null) => {
        // Même garde que pour la Tour : le Trou a pu se fermer entre-temps.
        const stillOpen = await HoleRepository.findByGuildIdAndStarted(guildId);
        if (!stillOpen) {
            return replyInteraction.editReply({
                content:
                    "Le Trou vient de se terminer : ton jeu n'a pas été consommé.",
            });
        }

        await HoleStatsRepository.completeGames(userDb, season, appid);
        try {
            ensureGameInDb();
            const result = await holeSeason(
                client,
                guildId,
                replyInteraction,
                userDb,
                author,
                gameName,
                appid,
                firstUnlock,
                { cacaReason },
            );
            await logValidation("hole").catch(() => {});
            return result;
        } catch (err) {
            await HoleStatsRepository.rollbackGame(userDb, season, appid).catch(
                () => {},
            );
            await StalkerBonusRepository.release({
                season,
                appid,
                userId: userDb.id,
            }).catch(() => {});
            logger.error({
                prefix: "HOLE",
                message: `validation annulée (${appid}) : ${err.message ?? err}`,
            });
            return replyInteraction.editReply({
                content:
                    err.code === "HOLE_CLOSED"
                        ? "Le Trou vient de se terminer : ton jeu n'a pas été consommé."
                        : "Une erreur est survenue : ton jeu n'a pas été consommé. Réessaie.",
            });
        }
    };

    const route = resolveValidationRoute({
        caca,
        tourAvailable,
        holeAvailable,
    });

    // Jeu caca : routage direct vers le Trou, sinon refus.
    if (route.action === "direct_hole") {
        // Pas de message intermédiaire : l'embed du Trou explique le pourquoi.
        return validateHole(interaction, cacaReason);
    }
    if (route.action === "refuse_caca") {
        return interaction.editReply({
            content:
                "Ce jeu est un jeu 💩, mais le Trou est terminé.. Il ne peut pas être validé dans la Tour.",
        });
    }

    // Boutons selon les cibles disponibles.
    // La Tour est individuelle : on se base sur l'étage du joueur
    const row = new ActionRowBuilder();
    if (route.targets.includes("tower")) {
        const towerStat = await TowerStatsRepository.findByUserAndSeason(
            userDb,
            season,
        );
        const etageParPalier = SEASONS[String(season)]?.ETAGE_PAR_PALIER ?? 5;
        const playerFloor = towerStat?.currentFloor ?? 0;
        let playerAtBoss = false;
        if (playerFloor > 0 && playerFloor % etageParPalier === 0) {
            const bossOrder = playerFloor / etageParPalier - 1;
            const playerBoss = await TowerRepository.findBoss(
                currentTower.id,
                season,
                bossOrder,
            );
            // Ne pas suggérer « attaquer » tant que le boss n'a pas été révélé.
            playerAtBoss =
                !!playerBoss && playerBoss.hp > 0 && playerBoss.isDiscovered;
        }

        row.addComponents(
            new ButtonBuilder()
                .setCustomId("tower_validate")
                .setLabel(
                    playerAtBoss
                        ? "⚔️ Attaquer le boss (tour)"
                        : "⬆️ Grimper la tour",
                )
                .setStyle(ButtonStyle.Primary),
        );
    }
    if (route.targets.includes("hole")) {
        const holeBoss = hole
            ? await HoleRepository.findCurrentBoss(hole.id, season)
            : null;
        row.addComponents(
            new ButtonBuilder()
                .setCustomId("hole_validate")
                .setLabel(
                    holeBoss
                        ? "⚔️ Attaquer Camper-Hunter"
                        : "🕳️ Jeter dans le trou",
                )
                .setStyle(ButtonStyle.Secondary),
        );
    }

    const response = await interaction.editReply({
        content: "Où veux-tu valider ce jeu ?",
        components: [row],
    });

    let handled = false;
    const collector = response.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 60_000,
        filter: (i) => i.user.id === interaction.user.id,
    });

    collector.on("collect", async (i) => {
        if (handled) return;
        handled = true;
        collector.stop("handled");

        // Accuse réception du clic, retire les boutons et affiche un état de
        // chargement en attendant la fin de la validation (Steam, combat, feed).
        await i.deferUpdate();
        await i
            .editReply({
                content: "⏳ Validation en cours..",
                components: [],
            })
            .catch(() => {});

        if (i.customId === "tower_validate") {
            await validateTower(i);
        } else if (i.customId === "hole_validate") {
            await validateHole(i);
        }

        // `editReply` ne remplace que les champs fournis : sans ce nettoyage,
        // le texte « ⏳ Validation en cours.. » resterait affiché au-dessus du
        // résultat. On ne le retire que s'il est encore là (une réponse texte
        // comme « C'est fini pour toi aussi ! » doit rester).
        try {
            const reply = await i.fetchReply();
            if (reply.content?.startsWith("⏳ Validation en cours")) {
                await i.editReply({ content: "" });
            }
        } catch {
            // Message supprimé ou interaction expirée : rien à nettoyer.
        }
    });

    collector.on("end", async (_collected, reason) => {
        if (handled) return;
        if (reason === "time") {
            await interaction
                .editReply({
                    content: "⏱️ Temps écoulé : aucune validation effectuée.",
                    components: [],
                })
                .catch(() => {});
        }
    });
};

exports.validerJeu = validerJeu;
