const { createEmbed } = require("../../envoiMsg");

/**
 * Remplace les placeholders d'un message de saison.
 */
function initDesc(desc, gameName = "", author = "", boss = "", palier = "") {
    return desc
        .replace(/\${gameName}/g, gameName)
        .replace(/\${author}/g, author)
        .replace(/\${boss}/g, boss)
        .replace(/\${palier}/g, palier);
}

/**
 * Construit l'embed standard d'un événement, avec les champs de bonus.
 */
function initEmbed(title, url, desc, color, footer, infoBonus) {
    const embed = createEmbed({
        title: title,
        url: url,
        desc: desc,
        color: color,
        footer: {
            text: footer,
        },
    });
    if (infoBonus?.cacaReason) {
        embed.addFields({
            name: "💩 Pourquoi le Trou ?",
            value: infoBonus.cacaReason,
            inline: false,
        });
    }
    if (infoBonus.isHiddenApp) {
        embed.addFields({
            name: "🎯 Bonus caché !",
            value: "Tu as complété un jeu caché par les admins !",
            inline: true,
        });
    }
    if (infoBonus.genresFound) {
        embed.addFields({
            name: "📚 Genre du mois !",
            value: `Un petit bonus car ton jeu correspond au **genre** : \`${infoBonus.genresFound}\` !`,
            inline: true,
        });
    }
    if (infoBonus.tagFound) {
        embed.addFields({
            name: "🏷️ Tag du mois !",
            value: `Un petit bonus car ton jeu correspond au **tag** : \`${infoBonus.tagFound}\` !`,
            inline: true,
        });
    }
    if (infoBonus.nbYearsBonus) {
        embed.addFields({
            name: "⏳ Backlog bonus !",
            value: `Ton premier succès date du \`${infoBonus.dateFirstUnlock}\`, soit il y a plus de \`${infoBonus.nbYearsBonus}\` ans ! 👴`,
            inline: true,
        });
    }
    return embed;
}

/**
 * Retourne un élément aléatoire d'un tableau.
 */
function pickRandom(array) {
    return array[Math.floor(Math.random() * array.length)];
}

module.exports = {
    initDesc,
    initEmbed,
    pickRandom,
};
