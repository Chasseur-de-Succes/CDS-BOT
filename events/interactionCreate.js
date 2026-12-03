const { Events, MessageFlags } = require("discord.js");
const ticket = require("./interactions/ticket");
const { sendStackTrace } = require("../util/envoiMsg");
module.exports = {
    name: Events.InteractionCreate,
    async execute(interaction) {
        // Interactions liées aux tickets
        if (interaction.customId?.split("-")[0] === "ticket") {
            await ticket.execute(interaction);
        }

        // Autres interactions
        if (interaction.isChatInputCommand()) {
            const command = interaction.client.commands.get(
                interaction.commandName,
            );

            if (!command) {
                console.error(
                    `No command matching ${interaction.commandName} was found.`,
                );
                return;
            }

            let developers = [];
            for (const devId of process.env.DEVELOPERS.split(",")) {
                developers.push(devId);
            }

            if (command.devOnly && !developers.includes(interaction.user.id)) {
                return interaction.reply({
                    content: "🚫 Commande réservée aux développeurs.",
                    ephemeral: true,
                });
            }

            try {
                await command.execute(interaction);
            } catch (error) {
                console.error(error);

                sendStackTrace(
                    interaction.client,
                    error,
                    `Erreur lors de l'exécution de la commande ${interaction.commandName}`,
                );
                // TODO Embed error
                const content =
                    "There was an error while executing this command!";
                if (interaction.deferred || interaction.replied) {
                    await interaction.editReply({ content });
                } else {
                    await interaction.reply({
                        content,
                        flags: MessageFlags.Ephemeral,
                    });
                }
            }
        } else if (interaction.isAutocomplete()) {
            const command = interaction.client.commands.get(
                interaction.commandName,
            );

            if (!command) {
                console.error(
                    `No command matching ${interaction.commandName} was found.`,
                );
                return;
            }

            try {
                await command.autocomplete(interaction);
            } catch (error) {
                console.error(error);
            }
        }
    },
};
