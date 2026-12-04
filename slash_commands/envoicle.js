const {
    EmbedBuilder,
    SlashCommandBuilder,
    StringSelectMenuBuilder,
    ActionRowBuilder,
    InteractionContextType,
    MessageFlags,
} = require("discord.js");
const { YELLOW } = require("../data/colors.json");
const { createError, feedBotMetaAch } = require("../util/envoiMsg");
const { getAchievement } = require("../util/msg/stats");
const { createLogs } = require("../util/envoiMsg");
const {
    UserRepository,
    GameItemShopRepository,
    StatsRepository,
} = require("../repositories");

module.exports = {
    data: new SlashCommandBuilder()
        .setName("envoi-cle")
        .setDescription(`Envoi ta clé steam à l'acheteur`)
        .setContexts([
            InteractionContextType.Guild,
            InteractionContextType.BotDM,
        ])
        .addStringOption((option) =>
            option
                .setRequired(true)
                .setName("cle")
                .setDescription("La clé Steam à envoyer"),
        ),
    async execute(interaction) {
        const client = interaction.client;
        const daKey = interaction.options.get("cle")?.value;
        const vendeur = interaction.user;
        const isInGuild = interaction.inGuild();

        // recupere l'user dans la db
        const vendeurDb = await UserRepository.findByDiscordUser(vendeur);
        if (!vendeurDb) {
            // Si pas dans la BDD
            return interaction.reply({
                embeds: [
                    createError(
                        `${vendeur.user.tag} n'a pas encore de compte ! Pour s'enregistrer : \`/register\``,
                    ),
                ],
            });
        }

        // cherche l'item en 'pending'
        const items = await GameItemShopRepository.findPendingItems(
            vendeurDb.id,
            "pending",
        );

        let embed = new EmbedBuilder();

        if (items.length === 0) {
            embed.setDescription("Pas de jeu en cours de vente");
            return interaction.reply({
                embeds: [embed],
                flags: isInGuild ? MessageFlags.Ephemeral : undefined,
            });
        }

        if (items.length === 1) {
            const item = items[0];

            embed = await sendKey(client, vendeur, vendeurDb, item, daKey);

            return interaction.reply({
                embeds: [embed],
                flags: isInGuild ? MessageFlags.Ephemeral : undefined,
            });
        }

        const itemsSelect = [];
        for (const i of items) {
            itemsSelect.push({
                label: i.gameInfo.name,
                description: `acheté par ${i.buyerInfo.username}`,
                value: `${i.id}`,
            });
        }

        const select = new StringSelectMenuBuilder()
            .setCustomId("acheteurs")
            .setPlaceholder("Quel item ?")
            .addOptions(itemsSelect);

        const row = new ActionRowBuilder().addComponents(select);

        const msgEmbed = await interaction.reply({
            content:
                "Plusieurs jeux en cours de vente !\nPour quel **jeu** et pour **qui** est cette clé ?",
            components: [row],
            flags: isInGuild ? MessageFlags.Ephemeral : undefined,
        });

        // attend une interaction bouton de l'auteur de la commande
        let filter;
        let itrSelect;
        try {
            filter = (i) => {
                i.deferUpdate();
                return i.user.id === interaction.user.id;
            };
            itrSelect = await msgEmbed.awaitMessageComponent({
                filter,
                time: 30000, // 5min
            });
        } catch (error) {
            // a la fin des 5min, on enleve le select
            await interaction.editReply({ components: [] });
            return;
        }
        // on enleve le select
        await interaction.editReply({ components: [] });

        const idItem = itrSelect.values[0];

        const item = await GameItemShopRepository.findByIdWithRelations(idItem);
        embed = await sendKey(
            client,
            vendeur,
            vendeurDb,
            item,
            daKey,
        );

        await interaction.editReply({
            embeds: [embed],
            components: [],
            flags: isInGuild ? MessageFlags.Ephemeral : undefined,
        });
    },
};

async function sendKey(client, vendeur, vendeurDb, item, daKey) {
    const embed = new EmbedBuilder();

    const guildId = item.guildId;
    const buyerDb = item.buyerInfo;
    const game = item.gameInfo;

    const gameUrlHeader = `https://steamcdn-a.akamaihd.net/steam/apps/${game.appid}/header.jpg`;

    // recherche de l'acheteur
    const guild = await client.guilds.cache.get(guildId);
    const acheteur = guild.members.cache.get(buyerDb.discordId);

    // si acheteur trouvé
    // TODO si error lors envoi message (acheteur a bloqué MP ou X raison)
    // TODO si envoi ok, msg confirmation, sinon msg erreur
    if (acheteur) {
        const acheteurDb = await UserRepository.findByDiscordUser(acheteur);

        // - envoi cle a l'acheteur
        try {
            const kdOembed = new EmbedBuilder()
                .setTitle("💰 BOUTIQUE - LA CLÉ 💰")
                .setThumbnail(gameUrlHeader)
                .setColor(YELLOW)
                .setDescription(`${vendeur} t'envoie la clé pour le jeu ***${game.name}*** :

                ⬇️⬇️⬇️
                **${daKey}**
                ⬆️⬆️⬆️

                🙏 Merci d'avoir utilisé CDS Boutique !
                N'hésitez pas de nouveau à claquer votre pognon dans **2 jours** ! 🤑
                
                *En cas de problème, contactez un admin !*`);
            await acheteur.send({
                embeds: [kdOembed],
            });
        } catch (error) {
            if ([50007, 50278].includes(error.code)) {
                logger.warn(
                    `DM impossible pour ${acheteur.displayName}. Raison: DM restriction (Erreur Discord ${error.code})`,
                );
            } else {
                logger.error(`Erreur inattendue : ${error}`);
            }

            embed
                .setTitle("⚠️ VENTE ANNULÉE ⚠️")
                .setDescription(`${acheteur} n'accepte pas les messages privés !
        
                    *La vente est annulée, je répète la vente est annulée !*
                    
                    **Veuillez réessayer quand l'acheteur aura modifié ses paramètres de confidentialité ou de contacter un admin pour annuler la vente.**`);
            return embed;
        }

        // maj state
        await GameItemShopRepository.update(item.id, { state: "done" });

        // maj stat vendeur & acheteur
        await StatsRepository.incrementShopSold(vendeurDb.id);
        await StatsRepository.incrementShopBought(acheteurDb.id);

        // test si achievement unlock
        const achievementUnlock = await getAchievement(vendeurDb, "shop");
        if (achievementUnlock) {
            await feedBotMetaAch(client, guildId, vendeur, achievementUnlock);
        }

        // log 'Acheteur a confirmé et à reçu la clé JEU en MP - done'
        await createLogs(
            client,
            guildId,
            "Achat jeu dans le shop",
            `~~1️⃣ ${acheteur} achète **${game.name}** à **${item.price} ${process.env.MONEY}**~~
            2️⃣ ${vendeur} a envoyé la clé & ${acheteur} a reçu la clé ! C'est terminé !`,
            `ID vente : ${item.id}`,
            YELLOW,
        );

        // ajoute montant du jeu au porte-monnaie du vendeur
        await UserRepository.addMoney(vendeurDb.id, item.price);

        embed
            .setTitle("💰 BOUTIQUE - VENTE FINIE 💰")
            .setDescription(`${acheteur} a reçu la clé du jeu ***${game.name}*** que vous aviez mis en vente !
    
                Vous avez bien reçu vos ***${item.price} ${process.env.MONEY}***, ce qui vous fait un total de ...
                💰 **${vendeurDb.money} ${process.env.MONEY}** !
                
                *En cas de problème, contactez un admin !*`);
    }
    return embed;
}
