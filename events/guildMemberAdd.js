const { CORNFLOWER_BLUE } = require("../data/colors.json");
const { EmbedBuilder, Events } = require("discord.js");
const { sendLogs, sendStackTrace } = require("../util/envoiMsg");
const { CDS } = require("../data/emojis.json");
const { discordTimestamp } = require("../util/discordFormatters");
const { UserRepository } = require("../repositories");

module.exports = {
    name: Events.GuildMemberAdd,
    async execute(member) {
        const client = member.client;
        const user = member.user;
        const timestamp = discordTimestamp(user.createdTimestamp, "R");
        const embed = new EmbedBuilder()
            .setColor(CORNFLOWER_BLUE)
            .setTitle("Nouveau membre")
            .setDescription(member.toString())
            .addFields(
                {
                    name: "Âge du compte",
                    value: `${timestamp}`,
                },
                { name: "ID", value: `${member.id}` },
            );

        // Nouveau
        const nouveau = member.guild.roles.cache.find(
            (r) => r.name === "Nouveau",
        );
        if (nouveau) {
            await member.roles.add(nouveau);
        }

        // recup "a-lire"
        const alire = client.channels.cache.find((r) => r.name === "💬a-lire");
        // recup "bienvenue"
        const bienvenue = member.guild.systemChannel;

        if (alire && bienvenue) {
            const msgBienvenue = `> Bienvenue à toi ${user}, tu trouveras ici d'autres chasseurs de succès francophones ! ${CDS}
> Si tu veux accéder au reste du Discord, c'est par ici ➡️ ${alire}
> On espére te voir participer à la vie du groupe, et tu verras, ensemble, la chasse aux succès est encore plus amusante !`;

            await client.channels.cache.get(bienvenue.id).send(msgBienvenue);
        }

        // Only CDS serveur
        if (member.guild.id === process.env.GUILD_ID) {
            // remove leftAt
            const userDB = await UserRepository.findByDiscordUser(user);
            if (userDB) {
                try {
                    const result = await UserRepository.update(userDB.id, {
                        leftAt: null,
                    });

                    if (result !== 1) {
                        throw new Error(
                            `DANGER ANONYMIZATION : impossible de supprimer le leftAt de l'utilisateur ${userDB.id}. L'utilisateur va être automatiquement anonymisé à tort ! ACTION MANUELLE REQUISE !`,
                        );
                    }
                } catch (error) {
                    logger.error(`${error.message}\n${error.stack}`);
                    sendStackTrace(
                        client,
                        error,
                        `DANGER ANONYMIZATION : impossible de supprimer le leftAt de l'utilisateur ${userDB.id}. L'utilisateur va être automatiquement anonymisé à tort ! ACTION MANUELLE REQUISE !`,
                    );
                }
            }
        }

        sendLogs(client, member.guild.id, embed);
    },
};
