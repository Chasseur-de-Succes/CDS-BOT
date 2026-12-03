const {
    SlashCommandBuilder,
    EmbedBuilder,
    ButtonBuilder,
    ButtonStyle,
    ActionRowBuilder,
    time,
    InteractionContextType,
} = require("discord.js");
const { createError } = require("../util/envoiMsg");
const { TimestampStyles } = require("@discordjs/formatters");
const { DISCORD_LIMITS } = require("../util/constants");
const { UserRepository, GroupRepository } = require("../repositories");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("calendrier")
        .setDescription("Affiche le calendrier des prochains événements")
        .setContexts([
            InteractionContextType.Guild,
            InteractionContextType.BotDM,
        ])
        .addUserOption((option) =>
            option
                .setName("target")
                .setDescription("Cet utilisateur en particulier"),
        ),
    async execute(interaction) {
        const client = interaction.client;
        const guildId = interaction.guildId;
        // si aucun argument pour target, on prend l'utilisateur qui a envoyé la commande
        const user = interaction.options.getUser("target") ?? interaction.user;

        const dbUser = await UserRepository.findByDiscordId(user.id);

        if (!dbUser) {
            // Si pas dans la BDD
            const embedErr = createError(
                `${user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
            );
            return interaction.reply({ embeds: [embedErr] });
        }

        // message en attente
        await interaction.deferReply();

        // récupération du jour courant (sert d'index)
        let today = new Date();
        const embed = await createEmbed(
            new Date(),
            guildId,
            dbUser,
            user.username,
        );

        // boutons prev, auj, next
        const precedent = new ButtonBuilder()
            .setCustomId("prev")
            .setLabel("⇐")
            .setStyle(ButtonStyle.Danger);
        const auj = new ButtonBuilder()
            .setCustomId("today")
            .setLabel(`Aujourd'hui`)
            .setStyle(ButtonStyle.Secondary);
        const suivant = new ButtonBuilder()
            .setCustomId("next")
            .setLabel("⇒")
            .setStyle(ButtonStyle.Danger);

        const row = new ActionRowBuilder().addComponents(
            precedent,
            auj,
            suivant,
        );

        // envoi de l'embed
        const message = await interaction.editReply({
            embeds: [embed],
            components: [row],
        });

        // Collect button interactions
        const collector = message.createMessageComponentCollector({
            filter: ({ user }) => user.id === interaction.user.id,
            time: 300000, // 5min
        });

        collector.on("collect", async (itr) => {
            if (itr.customId === "prev") {
                today.setDate(today.getDate() - 7);
            } else if (itr.customId === "today") {
                today = new Date();
            } else if (itr.customId === "next") {
                today.setDate(today.getDate() + 7);
            }

            // Respond to interaction by updating message with new embed
            await itr.update({
                embeds: [
                    await createEmbed(
                        new Date(today),
                        guildId,
                        dbUser,
                        user.username,
                    ),
                ],
                components: [row],
            });
        });

        // apres 5 min, on "ferme"
        collector.on("end", async () => {
            await interaction.editReply({
                embeds: [
                    await createEmbed(
                        new Date(today),
                        guildId,
                        dbUser,
                        user.username,
                    ),
                ],
                components: [],
            });
        });
    },
};

// retourne le lundi et le dimanche de la semaine contenant la date donnée
function getWeekRange(date) {
    const day = new Date(date);
    // getDay() renvoie 0 pour dimanche : on le ramène en fin de semaine
    const dayOfWeek = (day.getDay() + 6) % 7; // 0 = lundi .. 6 = dimanche

    const monday = new Date(day);
    monday.setDate(day.getDate() - dayOfWeek);
    monday.setHours(0, 0, 0, 0);

    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    sunday.setHours(23, 59, 59, 999);

    return { monday, sunday };
}

// Limite de caractères par jour : on garde une marge pour le titre, le footer
// et les noms de fields afin de rester sous la limite totale de l'embed.
const CALENDAR_OVERHEAD = 300;
const MAX_FIELD_LENGTH = Math.min(
    DISCORD_LIMITS.EMBED_FIELD_VALUE_MAX_LENGTH,
    Math.floor(
        (DISCORD_LIMITS.EMBED_TOTAL_MAX_LENGTH - CALENDAR_OVERHEAD) / 7,
    ),
);

// Construit la valeur d'un field à partir des sessions du jour, en tronquant
// proprement si la limite Discord est dépassée.
function formatSessions(sessions) {
    if (sessions.length === 0) return "◾◾◾";

    const full = sessions.join("\n");
    if (full.length <= MAX_FIELD_LENGTH) return full;

    const parts = [];
    let length = 0;
    const reserve = 30; // place pour la ligne "… et N autres"

    for (let i = 0; i < sessions.length; i++) {
        const separator = parts.length > 0 ? 1 : 0;
        if (
            length + separator + sessions[i].length + reserve >
            MAX_FIELD_LENGTH
        ) {
            const omitted = sessions.length - i;
            parts.push(`… et ${omitted} autre${omitted > 1 ? "s" : ""}`);
            break;
        }
        parts.push(sessions[i]);
        length += separator + sessions[i].length;
    }

    return parts.join("\n");
}

// créer un embed, du lundi au dimanche de la date donnée
// contenant pour chaque jour les événements de l'utilisateur donné
async function createEmbed(date, guildId, dbUser, username) {
    // récupère le lundi / dimanche de la semaine du jour donnée
    const { monday: crtLundi, sunday: crtDimanche } = getWeekRange(date);
    const jours = await findEventBetween(
        crtLundi,
        crtDimanche,
        guildId,
        dbUser,
    );

    // création de l'embed sur la semaine courante
    const weekStart = crtLundi.toLocaleDateString([], {
        day: "numeric",
        month: "short",
    });
    const weekEnd = crtDimanche.toLocaleDateString([], {
        day: "numeric",
        month: "short",
    });

    const titre = `🗓️ ${weekStart} ➡️ ${weekEnd}`;

    const footer = `planning de ${username}`;

    return new EmbedBuilder()
        .setColor("Red")
        .setTitle(titre)
        .setFooter({ text: footer })
        .addFields(jours);
}

// cherche les événements d'un utilisateur donné, sur une période donnée
// retourne un tableau de field ({name: "..", value: "..}) pour être inséré directement dans l'embed
async function findEventBetween(lundi, dimanche, guildId, dbUser) {
    const options = {
        month: "short",
        day: "numeric",
    };
    logger.info(
        `.. recherche event du ${lundi.toLocaleDateString(
            "fr-FR",
            options,
        )} au ${dimanche.toLocaleDateString("fr-FR", options)}`,
    );

    // parcours de la semaine
    const jours = [];
    for (let i = 0; i < 7; i++) {
        // nouvelle instance de Date à partir du lundi
        const date = new Date(lundi);
        // +i jour
        date.setDate(date.getDate() + i);

        // recup groupes qui ont la date courante
        const groups = await GroupRepository.findByEventDateAndMember(
            date,
            dbUser,
            guildId,
        );

        const sessions = [];
        for (const group of groups) {
            const { channelId, dates, gameInfo } = group;
            const game = gameInfo?.name ?? "Jeu inconnu";

            // compare la journée complète (jour + mois + année)
            const found = (dates ?? []).filter(
                (d) => date.toDateString() === d.toDateString(),
            );

            for (const foundElement of found) {
                sessions.push(
                    `**| ${time(
                        foundElement,
                        TimestampStyles.ShortTime,
                    )} |**\n*${game}*\n<#${channelId}>`,
                );
            }
        }

        jours[i] = {
            name: date.toLocaleDateString("fr-FR", {
                weekday: "short",
                day: "2-digit",
            }),
            value: formatSessions(sessions),
            inline: i !== 6, // si dernier (dimanche) pas de inline
        };
    }

    return jours;
}
