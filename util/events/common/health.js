/**
 * Affiche la barre de vie du boss avec des émojis colorés en fonction de son
 * pourcentage de vie.
 * @param {{hp: number, maxHp: number}} boss
 * @returns {string}
 */
function displayHealth(boss) {
    const totalHP = 5;
    const filledRatio = (boss.hp / boss.maxHp) * totalHP;
    const filledHP = Math.floor(filledRatio);
    const hasIntermediate = filledRatio > filledHP;
    const emptyHP = totalHP - filledHP - (hasIntermediate ? 1 : 0);

    let filledEmoji = "🟩";
    if (boss.hp / boss.maxHp <= 0.3) {
        filledEmoji = "🟥";
    } else if (boss.hp / boss.maxHp <= 0.6) {
        filledEmoji = "🟨";
    }
    const intermediateEmoji = "🟧";
    const emptyEmoji = "⬜";

    return `${filledEmoji.repeat(filledHP)}${
        hasIntermediate ? intermediateEmoji : ""
    }${emptyEmoji.repeat(emptyHP)}`;
}

module.exports = {
    displayHealth,
};
