const { AttachmentBuilder, EmbedBuilder, MessageFlags } = require("discord.js");
const { CORNFLOWER_BLUE } = require("../../../data/colors.json");
const { createError } = require("../../../util/envoiMsg");
const { DISCORD_LIMITS } = require("../../../util/constants");
const {
    UserRepository,
    GameRepository,
    TowerRepository,
    TowerStatsRepository,
    HoleRepository,
} = require("../../../repositories");

const mesJeux = async (interaction) => {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    // L'utilisateur qui exécute la commande (pas d'option : uniquement soi-même)
    const user = interaction.user;
    const userDb = await UserRepository.findByDiscordUser(user);
    if (!userDb) {
        return interaction.editReply({
            embeds: [
                createError(
                    `${user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
                ),
            ],
        });
    }

    // saison en cours (Tour en cours ou Trou encore ouvert)
    const currentTower = await TowerRepository.findCurrentSeason(
        interaction.guildId,
    );
    const currentHole = await HoleRepository.findCurrentSeason(
        interaction.guildId,
    );
    const season = currentTower?.season ?? currentHole?.season;
    if (typeof season === "undefined") {
        return interaction.editReply({
            embeds: [createError("L'événement n'a pas encore commencé !")],
        });
    }

    // récup les stats tower de l'user pour la saison
    const towerStats = await TowerStatsRepository.findByUserAndSeason(
        userDb,
        season,
    );
    if (!towerStats) {
        return interaction.editReply({
            embeds: [createError("Tu n'es pas inscrit à l'événement !")],
        });
    }

    const completedGames = towerStats.completedGames ?? [];
    if (completedGames.length === 0) {
        return interaction.editReply({
            embeds: [
                createError(
                    `Tu n'as validé aucun jeu pour la saison ${season}.`,
                ),
            ],
        });
    }

    // on récupère les jeux validés par l'utilisateur
    let games = `LISTE DES JEUX VALIDÉS PAR ${user.tag}:\n\n`;
    for (const appid of completedGames) {
        const gameDb = await GameRepository.findByAppid(appid);
        if (!gameDb) {
            games += `- Jeu introuvable dans la base (${appid})\n`;
        } else {
            games += `- ${gameDb.name} (${gameDb.appid})\n`;
        }
    }

    const embed = new EmbedBuilder()
        .setColor(CORNFLOWER_BLUE)
        .setTitle(`🗼 Saison ${season} — Tes jeux validés`)
        .setFooter({
            text: `${completedGames.length} jeu(x) validé(s)`,
        });

    // Si la liste tient dans un embed, on l'affiche directement.
    if (games.length <= DISCORD_LIMITS.EMBED_DESCRIPTION_MAX_LENGTH) {
        return interaction.editReply({
            embeds: [embed.setDescription(games)],
        });
    }

    // Sinon on l'envoie en fichier (comme la commande admin).
    const file = new AttachmentBuilder(Buffer.from(games, "utf-8"), {
        name: `games_${user.tag}.txt`,
    });
    return interaction.editReply({
        embeds: [embed.setDescription("Liste envoyée en fichier.")],
        files: [file],
    });
};

exports.mesJeux = mesJeux;
