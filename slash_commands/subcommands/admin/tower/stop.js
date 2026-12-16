const { endSeason } = require("../../../../util/events/tower/towerUtils");
const { endHole } = require("../../../../util/events/hole/holeUtils");
const { TowerRepository, HoleRepository } = require("../../../../repositories");

async function stop(interaction) {
    // La clôture rafraîchit le feed (requêtes + édition) : on prend de la marge.
    await interaction.deferReply();

    // tour en cours (started = true)
    const currentTower = await TowerRepository.findCurrentSeason(
        interaction.guildId,
    );
    const currentHole = await HoleRepository.findCurrentSeason(
        interaction.guildId,
    );

    // si déjà stop, on skip
    if (!currentTower && !currentHole) {
        return await interaction.editReply({
            content: "Évènement déjà arrêté !",
        });
    }
    logger.info(".. arrêt event tower");

    // Les deux fins sont idempotentes ; on ne ferme que ce qui est ouvert.
    if (currentTower) {
        await endSeason(
            interaction.client,
            currentTower.season,
            interaction.guildId,
            true,
        );
    }
    if (currentHole) {
        await endHole(
            interaction.client,
            currentHole.season,
            interaction.guildId,
            true,
        );
    }

    return await interaction.editReply({ content: "Évènement arrêté !" });
}

exports.stop = stop;
