const { EmbedBuilder, MessageFlags } = require("discord.js");
const {
    displayHealth,
    getRandomPrivateJokes,
} = require("../../../util/events/tower/towerUtils");
const { TowerRepository } = require("../../../repositories");

const infoBoss = async (interaction, options) => {
    const guildId = interaction.guildId;
    const currentTower = await TowerRepository.findCurrentSeason(guildId);
    const season = currentTower.season;
    if (typeof season === "undefined") {
        return interaction.reply({
            content: "Aucune saison en cours.",
            flags: MessageFlags.Ephemeral,
        });
    }

    // Récupère le boss courant non mort
    const currentBoss = await TowerRepository.findCurrentBoss(
        currentTower.id,
        currentTower.season,
    );
    if (!currentBoss) {
        return interaction.reply({
            content: "Aucun boss n'est actif actuellement.",
            flags: MessageFlags.Ephemeral,
        });
    }

    const description = `**Nom :** ${currentBoss.name}`;

    const embed = new EmbedBuilder()
        .setTitle("Information sur le boss courant")
        .setDescription(description)
        .setColor("#fffb00")
        .setFooter({
            text: `${getRandomPrivateJokes()}`,
        });
    embed.addFields({
        name: `${currentBoss.hp}/${currentBoss.maxHp}`,
        value: `${displayHealth(currentBoss)}`,
    });

    // Mécaniques de la saison 2
    if (currentBoss.weaknessType) {
        embed.addFields({
            name: "Faiblesse",
            value: `${currentBoss.weaknessType}${
                currentBoss.weaknessValue
                    ? ` : \`${currentBoss.weaknessValue}\``
                    : ""
            }`,
            inline: true,
        });
    }
    if (currentBoss.shieldType) {
        const status = currentBoss.shieldActive ? "actif" : "brisé";
        embed.addFields({
            name: "Bouclier",
            value: `${currentBoss.shieldType} (${currentBoss.shieldCurrent ?? 0}/${currentBoss.shieldThreshold ?? 0}) — ${status}`,
            inline: true,
        });
    }

    return interaction.reply({
        embeds: [embed],
    });
};

exports.infoBoss = infoBoss;
