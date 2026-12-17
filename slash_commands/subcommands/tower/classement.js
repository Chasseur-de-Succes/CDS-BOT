const { EmbedBuilder, MessageFlags } = require("discord.js");
const { CDS } = require("../../../data/emojis.json");
const {
    TowerRepository,
    UserRepository,
    TowerStatsRepository,
    HoleRepository,
} = require("../../../repositories");
const { createError } = require("../../../util/envoiMsg");

const ordinal = (n) => (n === 1 ? "1er" : `${n}ème`);

const classement = async (interaction, options) => {
    const client = interaction.client;
    const guildId = interaction.guildId;
    const currentTower = await TowerRepository.findCurrentSeason(guildId);
    const currentHole = await HoleRepository.findCurrentSeason(guildId);
    // soit saison donnée en option, sinon saison courante (Tour ou Trou)
    const season =
        options.getInteger("saison") ??
        currentTower?.season ??
        currentHole?.season;

    if (season === undefined) {
        return interaction.reply({
            content: "Aucune saison en cours.",
            flags: MessageFlags.Ephemeral,
        });
    }

    const authorDb = await UserRepository.findByDiscordUser(interaction.user);
    if (!authorDb) {
        // Si pas dans la BDD
        return interaction.reply({
            embeds: [
                createError(
                    `${interaction.user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
                ),
            ],
        });
    }

    logger.info(
        `[TOWER] ${interaction.user.tag} consulte le classement de la saison ${season}`,
    );

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // Même classement que le feed : par nombre de jeux validés.
    const top10 = await TowerStatsRepository.findTopByValidatedGames(season);

    if (top10.length === 0) {
        return interaction.editReply({
            content: `Aucun classement n'est disponible pour la saison ${season}..`,
        });
    }

    // Trouver la position de l'utilisateur courant
    const rankingCurrentUser =
        await TowerStatsRepository.findRankingByValidatedGames(
            season,
            authorDb,
        );
    const positionUserCourant = rankingCurrentUser
        ? Number(rankingCurrentUser.rank)
        : undefined;
    const jeuxUserCourant = rankingCurrentUser?.nbValidatedGames;

    // Générer les données pour l'embed
    let positions = "**";
    let joueurs = "";
    let jeuxBonus = "**";
    let i = 1;

    for (const entry of top10) {
        const discordUser = await client.users.fetch(entry.user.discordId);
        positions += `${i} -\n`;
        joueurs += `${discordUser}\n`;
        jeuxBonus += `${entry.nbValidatedGames ?? 0} / ${entry.nbBonus ?? 0}\n`;
        i++;
    }
    positions += "**";
    jeuxBonus += "**";

    let messageFooter;
    if (typeof positionUserCourant === "undefined") {
        messageFooter = "Tu n'as pas participé à cette saison.";
    } else {
        messageFooter = `Toi tu es ${ordinal(positionUserCourant)} avec ${jeuxUserCourant ?? 0} jeux validés.`;
    }

    // Créer un embed contenant le classement
    const embed = new EmbedBuilder()
        .setTitle(`🗼 Saison ${season}`)
        .setDescription("Classement des joueurs pour cette saison.")
        .addFields(
            { name: "🏁", value: positions, inline: true },
            { name: `${CDS}`, value: joueurs, inline: true },
            { name: "🎮 | 🎁", value: jeuxBonus, inline: true },
        )
        .setFooter({
            text: messageFooter,
        });

    return interaction.editReply({
        embeds: [embed],
    });
};

exports.classement = classement;
