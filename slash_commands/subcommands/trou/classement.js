const { EmbedBuilder, MessageFlags } = require("discord.js");
const { CDS } = require("../../../data/emojis.json");
const {
    HoleRepository,
    HoleStatsRepository,
    UserRepository,
} = require("../../../repositories");
const { createError } = require("../../../util/envoiMsg");
const { displayDepth } = require("../../../util/events/hole/holeUtils");

const classement = async (interaction, options) => {
    const client = interaction.client;
    const guildId = interaction.guildId;
    const currentHole = await HoleRepository.findCurrentSeason(guildId);
    // soit saison donnée en option, sinon saison courante
    const season = options.getInteger("saison") ?? currentHole?.season;

    if (typeof season === "undefined") {
        return interaction.reply({
            content: "Aucune saison en cours.",
            flags: MessageFlags.Ephemeral,
        });
    }

    const authorDb = await UserRepository.findByDiscordUser(interaction.user);
    if (!authorDb) {
        return interaction.reply({
            embeds: [
                createError(
                    `${interaction.user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
                ),
            ],
        });
    }

    logger.info(
        `[HOLE] ${interaction.user.tag} consulte le classement de la saison ${season}`,
    );

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const top10 = await HoleStatsRepository.findTop10UsersBySeason(season);
    if (top10.length === 0) {
        return interaction.editReply({
            content: `Aucun classement n'est disponible pour la saison ${season}..`,
        });
    }

    // Position du joueur courant
    const rankingCurrentUser = await HoleStatsRepository.findRankingForSeason(
        season,
        authorDb,
    );
    const positionUserCourant = rankingCurrentUser?.rank;
    const degatsUserCourant = rankingCurrentUser?.totalDamage;

    let positions = "**";
    let joueurs = "";
    let degats = "**";
    let bonus = "**";
    let jeux = "**";
    let i = 1;

    for (const entry of top10) {
        const discordUser = await client.users.fetch(entry.user.discordId);
        positions += `${i} - \n`;
        joueurs += `${discordUser}\n`;
        degats += `${entry.totalDamage}\n`;
        bonus += `${entry.nbBonus ?? 0}\n`;
        jeux += `${entry.nbValidatedGames ?? 0}\n`;
        i++;
    }
    positions += "**";
    degats += "**";
    bonus += "**";
    jeux += "**";

    let messageFooter;
    if (typeof positionUserCourant === "undefined") {
        messageFooter = "Tu n'as pas participé à cette saison.";
    } else {
        messageFooter = `Toi tu es ${positionUserCourant}ème avec ${degatsUserCourant} dégâts.`;
    }
    if (currentHole) {
        messageFooter += ` | ${displayDepth(currentHole)}`;
    }

    const embed = new EmbedBuilder()
        .setTitle(`🕳️ Saison ${season}`)
        .setDescription("Classement des joueurs pour cette saison.")
        .addFields(
            { name: "🏁", value: positions, inline: true },
            { name: `${CDS}`, value: joueurs, inline: true },
            { name: "💥", value: degats, inline: true },
            { name: "🎁", value: bonus, inline: true },
            { name: "🎮", value: jeux, inline: true },
        )
        .setFooter({ text: messageFooter });

    return interaction.editReply({ embeds: [embed] });
};

exports.classement = classement;
