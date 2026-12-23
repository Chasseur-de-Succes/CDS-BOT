const { SlashCommandBuilder, InteractionContextType } = require("discord.js");
const { classement, infoBoss } = require("./subcommands/trou");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("trou")
        .setDescription("Événement communautaire lié au Trou")
        .setContexts(InteractionContextType.Guild)
        .addSubcommand((sub) =>
            sub
                .setName("classement")
                .setDescription("Classement de l'événement du Trou")
                .addIntegerOption((option) =>
                    option
                        .setName("saison")
                        .setDescription("Saison de l'événement"),
                ),
        )
        .addSubcommand((sub) =>
            sub
                .setName("info-boss")
                .setDescription("Informations sur le boss du Trou"),
        ),
    async execute(interaction) {
        const subcommand = interaction.options.getSubcommand();
        if (subcommand === "classement") {
            await classement(interaction, interaction.options);
        } else if (subcommand === "info-boss") {
            await infoBoss(interaction, interaction.options);
        }
    },
};
