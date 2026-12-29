const { EmbedBuilder, MessageFlags } = require("discord.js");
const {
    displayHealth,
    getRandomPrivateJokes,
} = require("../../../util/events/tower/towerUtils");
const { TowerRepository, HoleRepository } = require("../../../repositories");
const { buildBossInfoFields } = require("../../../util/events/common/bossInfo");

const infoBoss = async (interaction, options) => {
    const guildId = interaction.guildId;
    // La Tour peut être terminée alors que le Trou tourne encore : on garde la
    // saison courante via l'un ou l'autre pour continuer à répondre.
    const [currentTower, currentHole] = await Promise.all([
        TowerRepository.findCurrentSeason(guildId),
        HoleRepository.findCurrentSeason(guildId),
    ]);
    const season = currentTower?.season ?? currentHole?.season;
    if (typeof season === "undefined") {
        return interaction.reply({
            content: "Aucune saison en cours.",
            flags: MessageFlags.Ephemeral,
        });
    }

    const tower =
        currentTower ??
        (await TowerRepository.findAnyByGuildIdAndSeason(guildId, season));
    const currentBoss = tower
        ? await TowerRepository.findCurrentBoss(tower.id, season)
        : null;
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
