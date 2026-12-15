const { EmbedBuilder, MessageFlags } = require("discord.js");
const {
    displayHealth,
    getRandomPrivateJokes,
} = require("../../../util/events/tower/towerUtils");
const { TowerRepository } = require("../../../repositories");
const { buildBossInfoFields } = require("../../../util/events/common/bossInfo");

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

    // Mécaniques de la saison 2 - masquées tant qu'elles n'ont pas été
    // découvertes collectivement (ou que le boss n'est pas vaincu).
    // Le rendu est partagé avec le feed de l'événement.
    for (const field of buildBossInfoFields(currentBoss)) {
        embed.addFields(field);
    }

    return interaction.reply({
        embeds: [embed],
    });
};

exports.infoBoss = infoBoss;
