const {
    SlashCommandBuilder,
    PermissionFlagsBits,
    InteractionContextType,
    MessageFlags,
} = require("discord.js");
const { createError } = require("../util/envoiMsg");
const { cancel, refund, deleteItem } = require("./subcommands/admin/shop");
const {
    start,
    stop,
    down,
    allGame,
    heal,
    boss,
} = require("./subcommands/admin/tower");
const {
    add: addObservation,
    remove: removeObservation,
    history: historyObservation,
    list: listObservation,
} = require("./subcommands/admin/observation");
const { CHANNEL, WEBHOOK_ARRAY, DISCORD_LIMITS } = require("../util/constants");
const { salon, avertissement, givemoney, add } = require("./subcommands/admin");
const {
    GroupRepository,
    GameItemShopRepository,
    TowerRepository,
} = require("../repositories");
const { truncateAutocompleteName } = require("../util/autocompleteUtils");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("admin")
        .setDescription("Gestion des différents paramètres du bot")
        .setContexts(InteractionContextType.Guild)
        .addSubcommandGroup((subcommandGroup) =>
            subcommandGroup
                .setName("tower")
                .setDescription("Gestion de l'événement lié à la tour")
                .addSubcommand((sub) =>
                    sub.setName("start").setDescription("Démarre l'événement"),
                )
                .addSubcommand((sub) =>
                    sub.setName("stop").setDescription("Arrête l'événement"),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("all-game")
                        .setDescription(
                            "Affiche tous les jeux validés par un utilisateur",
                        )
                        .addUserOption((option) =>
                            option
                                .setName("user")
                                .setDescription("L'utilisateur")
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("heal")
                        .setDescription(
                            "Valider un jeu (100%) et soigner le boss courant",
                        )
                        .addIntegerOption((option) =>
                            option
                                .setName("appid")
                                .setDescription("Appid du jeu Steam"),
                        )
                        .addIntegerOption((option) =>
                            option
                                .setName("jeu")
                                .setDescription("Nom du jeu")
                                .setAutocomplete(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("down")
                        .setDescription("Enlève un étage à un utilisateur")
                        .addUserOption((option) =>
                            option
                                .setName("user")
                                .setDescription("L'utilisateur")
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("boss")
                        .setDescription("Affiche ou modifie un boss de la Tour")
                        .addStringOption((option) =>
                            option
                                .setName("action")
                                .setDescription("Action à effectuer")
                                .setRequired(true)
                                .addChoices(
                                    { name: "show", value: "show" },
                                    { name: "set", value: "set" },
                                ),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("boss")
                                .setDescription("Boss concerné")
                                .setRequired(true)
                                .setAutocomplete(true),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("champ")
                                .setDescription("Champ à modifier (pour set)")
                                .setRequired(false)
                                .addChoices(
                                    { name: "hp", value: "hp" },
                                    { name: "maxHp", value: "maxHp" },
                                    {
                                        name: "criticalBonus",
                                        value: "criticalBonus",
                                    },
                                    {
                                        name: "weaknessType",
                                        value: "weaknessType",
                                    },
                                    {
                                        name: "weaknessValue",
                                        value: "weaknessValue",
                                    },
                                    {
                                        name: "shieldType",
                                        value: "shieldType",
                                    },
                                    {
                                        name: "shieldValue",
                                        value: "shieldValue",
                                    },
                                    {
                                        name: "shieldThreshold",
                                        value: "shieldThreshold",
                                    },
                                    {
                                        name: "shieldCurrent",
                                        value: "shieldCurrent",
                                    },
                                    {
                                        name: "shieldActive",
                                        value: "shieldActive",
                                    },
                                    {
                                        name: "shieldBreakPercent",
                                        value: "shieldBreakPercent",
                                    },
                                    {
                                        name: "weaknessDiscovered",
                                        value: "weaknessDiscovered",
                                    },
                                    {
                                        name: "shieldDiscovered",
                                        value: "shieldDiscovered",
                                    },
                                ),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("valeur")
                                .setDescription("Nouvelle valeur (pour set)")
                                .setRequired(false),
                        ),
                ),
        )
        .addSubcommandGroup((subcommandGroup) =>
            subcommandGroup
                .setName("shop")
                .setDescription("Gestion de la boutique")
                .addSubcommand((sub) =>
                    sub
                        .setName("cancel")
                        .setDescription("Annule une transaction **en cours**")
                        .addStringOption((option) =>
                            option
                                .setName("id")
                                .setDescription(
                                    "ID de la transaction (récupéré dans msg log)",
                                )
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("refund")
                        .setDescription("Rembourse une transaction **terminé**")
                        .addStringOption((option) =>
                            option
                                .setName("id")
                                .setDescription(
                                    "ID de la transaction (récupéré dans msg log)",
                                )
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("delete")
                        .setDescription("Supprime un item du shop")
                        .addUserOption((option) =>
                            option
                                .setName("vendeur")
                                .setDescription("Le vendeur")
                                .setRequired(true),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("jeu")
                                .setDescription("Nom du jeu")
                                .setAutocomplete(true)
                                .setRequired(true),
                        ),
                ),
        )
        .addSubcommandGroup((subcommandGroup) =>
            subcommandGroup
                .setName("observation")
                .setDescription("desc")
                .addSubcommand((sub) =>
                    sub
                        .setName("add")
                        .setDescription(
                            "Ajouter une note d'observation pour l'utilisateur mentionné.",
                        )
                        .addUserOption((option) =>
                            option
                                .setName("user")
                                .setDescription("L'utilisateur")
                                .setRequired(true),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("reason")
                                .setDescription(
                                    "Raison de la note d'observation",
                                )
                                .setMaxLength(500)
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("remove")
                        .setDescription(
                            "Supprimer une note d'observation pour l'utilisateur mentionné.",
                        )
                        .addIntegerOption((option) =>
                            option
                                .setName("id")
                                .setDescription(
                                    "ID de la note d'observation à supprimé (obtenable via l'historique)",
                                )
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("history")
                        .setDescription(
                            "Affiche l'historique des notes d'observation d'un utilisateur.",
                        )
                        .addUserOption((option) =>
                            option
                                .setName("user")
                                .setDescription("L'utilisateur")
                                .setRequired(true),
                        ),
                )
                .addSubcommand((sub) =>
                    sub
                        .setName("list")
                        .setDescription(
                            "Affiche la liste de tout les utilisateurs ayant au moins une note d'observation.",
                        )
                        .addIntegerOption((option) =>
                            option
                                .setName("page")
                                .setDescription("Numéro de la page")
                                .setRequired(false),
                        ),
                ),
        )
        .addSubcommandGroup((subcommandGroup) =>
            subcommandGroup
                .setName("group")
                .setDescription("Gestion des groupes")
                .addSubcommand((sub) =>
                    sub
                        .setName("add")
                        .setDescription(
                            "Ajoute un participant dans un groupe complet ou s'il a trop de groupes.",
                        )
                        .addUserOption((option) =>
                            option
                                .setName("membre")
                                .setDescription("Membre à ajouter")
                                .setRequired(true),
                        )
                        .addStringOption((option) =>
                            option
                                .setName("nom_group")
                                .setDescription("Nom du groupe")
                                .setRequired(true)
                                .setAutocomplete(true),
                        ),
                ),
        )
        .addSubcommand((sub) =>
            sub
                .setName("salon")
                .setDescription("Pour configurer les salons")
                .addStringOption((option) =>
                    option
                        .setName("nom_param_salon")
                        .setDescription("Nom du paramètre")
                        .setRequired(true)
                        .setAutocomplete(true),
                )
                .addChannelOption((option) =>
                    option
                        .setName("salon")
                        .setDescription(
                            "Nom du channel correspondant au paramètre",
                        ),
                )
                .addStringOption((option) =>
                    option.setName("hook").setDescription("URL du webhook"),
                ),
        )
        .addSubcommand((sub) =>
            sub
                .setName("avertissement")
                .setDescription("Donne ou enleve un avertissement")
                .addUserOption((option) =>
                    option
                        .setName("target")
                        .setDescription("Sur cet utilisateur en particulier")
                        .setRequired(true),
                )
                .addStringOption((option) =>
                    option
                        .setName("raison")
                        .setDescription("Raison de l'avertissement"),
                )
                .addIntegerOption((option) =>
                    option
                        .setName("nb")
                        .setDescription("Nombre d'avertissement (entre 0 et 3)")
                        .setMinValue(0)
                        .setMaxValue(3),
                ),
        )
        .addSubcommand((sub) =>
            sub
                .setName("givemoney")
                .setDescription(
                    "Donne ou retire à l'utilisateur mentionné, un montant d'argent",
                )
                .addUserOption((option) =>
                    option
                        .setName("target")
                        .setDescription("Cet utilisateur en particulier")
                        .setRequired(true),
                )
                .addIntegerOption((option) =>
                    option
                        .setName("montant")
                        .setDescription("Montant à donner ou à retirer")
                        .setRequired(true),
                ),
        )
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    async autocomplete(interaction) {
        // cmd adminshop delete, autocomplete sur nom jeu
        const focusedValue = interaction.options.getFocused(true);
        const vendeurId = interaction.options.get("vendeur")?.value;

        let filtered = [];

        if (focusedValue.name === "jeu") {
            if (focusedValue.value) {
                filtered = await GameItemShopRepository.findGameItemShopBy({
                    game: focusedValue.value,
                    seller: vendeurId,
                    notSold: true,
                    limit: 25,
                });
            } else {
                filtered = await GameItemShopRepository.findGameItemShopBy({
                    seller: vendeurId,
                    notSold: true,
                    limit: 25,
                });
            }

            // on ne prend que les 25 1er (au cas où)
            filtered = filtered.slice(0, 25).map((choice) => ({
                name: choice.gameInfo.name,
                value: String(choice.id),
            }));
        }

        // sur nom du salon
        if (focusedValue.name === "nom_param_salon") {
            filtered = CHANNEL.concat(WEBHOOK_ARRAY);
        }

        // sur nom du groupe
        if (focusedValue.name === "nom_group") {
            filtered = await GroupRepository.findByNameAndGuildId(
                focusedValue.value,
                interaction.guildId,
                DISCORD_LIMITS.CHOICES_PER_AUTOCOMPLETE,
            );

            // 25 premiers + si nom jeu dépasse limite imposé par Discord (100 char)
            filtered = filtered.slice(0, 25).map((element) => ({
                // si nom jeu dépasse limite imposé par Discord (100 char)
                name: truncateAutocompleteName(element.name),
                // on utilise l'id pour le groupe
                value: String(element.id),
            }));
        }

        // sur le boss de la Tour (saison en cours)
        if (focusedValue.name === "boss") {
            const currentTower = await TowerRepository.findCurrentSeason(
                interaction.guildId,
            );
            if (currentTower) {
                const bosses = await TowerRepository.findBosses(
                    currentTower.id,
                    currentTower.season,
                );
                const search = (focusedValue.value ?? "").toLowerCase();
                filtered = bosses
                    .filter(
                        (b) =>
                            b.name.toLowerCase().includes(search) ||
                            String(b.order + 1).includes(search),
                    )
                    .slice(0, 25)
                    .map((b) => ({
                        name: `Palier ${b.order + 1} — ${b.name}`,
                        value: String(b.id),
                    }));
            }
        }

        await interaction.respond(filtered);
    },
    async execute(interaction) {
        // seulement admin, même si setDefaultMemberPermissions est défini
        const isAdmin = interaction.member.permissions.has(
            PermissionFlagsBits.Administrator,
        );
        if (!isAdmin) {
            return interaction.reply({
                embeds: [
                    createError(
                        "Tu n'as pas le droit d'exécuter cette commande !",
                    ),
                ],
                flags: MessageFlags.Ephemeral,
            });
        }

        const subcommandGroup = interaction.options.getSubcommandGroup();
        const subcommand = interaction.options.getSubcommand();

        if (subcommandGroup === "tower") {
            if (subcommand === "start") {
                await start(interaction);
            } else if (subcommand === "stop") {
                await stop(interaction);
            } else if (subcommand === "all-game") {
                await allGame(interaction, interaction.options);
            } else if (subcommand === "down") {
                await down(interaction, interaction.options);
            } else if (subcommand === "heal") {
                await heal(interaction, interaction.options);
            } else if (subcommand === "boss") {
                await boss(interaction, interaction.options);
            }
        } else if (subcommandGroup === "shop") {
            if (subcommand === "cancel") {
                await cancel(interaction, interaction.options);
            } else if (subcommand === "refund") {
                await refund(interaction, interaction.options);
            } else if (subcommand === "delete") {
                await deleteItem(interaction, interaction.options);
            }
        } else if (subcommandGroup === "group") {
            if (subcommand === "add") {
                await add(interaction, interaction.options);
            }
        } else if (subcommand === "salon") {
            await salon(interaction, interaction.options);
        } else if (subcommand === "avertissement") {
            await avertissement(interaction, interaction.options);
        } else if (subcommand === "givemoney") {
            await givemoney(interaction, interaction.options);
        } else if (subcommandGroup === "observation") {
            if (subcommand === "add") {
                await addObservation(interaction, interaction.options);
            } else if (subcommand === "remove") {
                await removeObservation(interaction, interaction.options);
            } else if (subcommand === "history") {
                await historyObservation(interaction, interaction.options);
            } else if (subcommand === "list") {
                await listObservation(interaction, interaction.options);
            }
        }
    },
};
