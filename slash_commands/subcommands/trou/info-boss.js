const { EmbedBuilder, MessageFlags } = require("discord.js");
const { HoleRepository } = require("../../../repositories");
const { displayHealth } = require("../../../util/events/common/health");
const { displayDepth } = require("../../../util/events/hole/holeUtils");
const {
    PRIVATE_JOKES,
    MESSAGE,
} = require("../../../data/event/hole/constants.json");

const infoBoss = async (interaction) => {
    const guildId = interaction.guildId;
    const hole = await HoleRepository.findByGuildIdAndStarted(guildId);
    if (!hole) {
        return interaction.reply({
            content: "Le Trou n'est pas ouvert pour le moment..",
            flags: MessageFlags.Ephemeral,
        });
    }

    const boss = await HoleRepository.findBoss(hole.id, hole.season, 0);
    const depth = displayDepth(hole);

    // Boss pas encore révélé : on montre la profondeur collective
    if (!boss?.isDiscovered) {
        const mysterious =
            MESSAGE[String(hole.season)]?.MYSTERIOUS ??
            "Des bruits étranges remontent des profondeurs..\nPeut-être qu'un boss vous attend au fond. Peut-être pas..";
        const embed = new EmbedBuilder()
            .setTitle("🕳️ Information sur le Trou")
            .setDescription(mysterious)
            .setColor("#6B4F2A")
            .addFields({ name: "Profondeur", value: depth })
            .setFooter({
                text: PRIVATE_JOKES[
                    Math.floor(Math.random() * PRIVATE_JOKES.length)
                ],
            });
        return interaction.reply({
            embeds: [embed],
            flags: MessageFlags.Ephemeral,
        });
    }

    const embed = new EmbedBuilder()
        .setTitle(`Information sur ${boss.name}`)
        .setDescription(`**Nom :** ${boss.name}`)
        .setColor("#fffb00")
        .addFields({ name: "Profondeur", value: depth })
        .setFooter({
            text: PRIVATE_JOKES[
                Math.floor(Math.random() * PRIVATE_JOKES.length)
            ],
        });
    embed.addFields({
        name: `${boss.hp}/${boss.maxHp}`,
        value: `${displayHealth(boss)}`,
    });

    return interaction.reply({ embeds: [embed] });
};

exports.infoBoss = infoBoss;
