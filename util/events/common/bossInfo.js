/**
 * Champs d'embed décrivant les mécaniques d'un boss (faiblesse, bouclier).
 *
 * Partagé par `/tower info-boss` et par le feed de l'événement, pour que les
 * deux affichent exactement la même chose — notamment le masquage `???` tant
 * que la mécanique n'a pas été découverte collectivement.
 */

/**
 * Construit les champs « Faiblesse » et « Bouclier » d'un boss.
 *
 * Une mécanique est révélée si elle a été découverte collectivement ou si le
 * boss est mort (un boss vaincu ne cache plus rien).
 *
 * @param {object} boss instance TowerBoss (peut aussi servir pour un HoleBoss)
 * @returns {Array<{name: string, value: string, inline: boolean}>}
 */
function buildBossInfoFields(boss) {
    const fields = [];
    if (!boss) return fields;

    const bossDead = Number(boss.hp) <= 0;

    if (boss.weaknessType) {
        const revealed = boss.weaknessDiscovered || bossDead;
        fields.push({
            name: "Faiblesse",
            value: revealed
                ? `${boss.weaknessType}${
                      boss.weaknessValue ? ` : \`${boss.weaknessValue}\`` : ""
                  }`
                : "`???`",
            inline: true,
        });
    }

    if (boss.shieldType) {
        const revealed = boss.shieldDiscovered || bossDead;
        const status = boss.shieldActive ? "actif" : "brisé";
        fields.push({
            name: "Bouclier",
            value: revealed
                ? `${boss.shieldType} (${boss.shieldCurrent ?? 0}/${boss.shieldThreshold ?? 0}) — ${status}`
                : "`? / ?`",
            inline: true,
        });
    }

    return fields;
}

module.exports = {
    buildBossInfoFields,
};
