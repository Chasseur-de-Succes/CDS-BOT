const { SEASONS } = require("../../../data/event/hole/constants.json");

/**
 * Seuils de détection « caca » pour une saison, avec overrides env.
 *
 * @param {number} [season=2]
 * @returns {{seuilHeures: number, seuilRatio: number}}
 */
function getCacaThresholds(season = 2) {
    const config = SEASONS[String(season)] ?? {};

    return {
        seuilHeures: Number(
            process.env.HOLE_SEUIL_HEURES ?? config.SEUIL_HEURES ?? 1,
        ),
        seuilRatio: Number(
            process.env.HOLE_SEUIL_RATIO ?? config.SEUIL_RATIO ?? 15,
        ),
    };
}

/**
 * Détermine si un jeu est « caca » (jeu jeté dans le Trou).
 *
 * Règles :
 * - temps de jeu inconnu → `null` (choix manuel) ;
 * - 0 minute / très peu de temps (<= `seuilHeures`) → `true` ;
 * - trop de succès par heure (>= `seuilRatio`) → `true` ;
 * - sinon `false`.
 *
 * @param {Object} params
 * @param {number} [params.nbAchievements=0] Nombre total de succès du jeu.
 * @param {number|null|undefined} params.playtimeMinutes Temps de jeu en minutes.
 * @param {number} params.seuilHeures Seuil bas en heures.
 * @param {number} params.seuilRatio Succès/heure au-delà duquel c'est caca.
 * @returns {boolean|null} `true`/`false`, ou `null` si inconnu.
 */
function isCacaGame({
    nbAchievements = 0,
    playtimeMinutes,
    seuilHeures,
    seuilRatio,
} = {}) {
    if (playtimeMinutes == null) return null;

    const heures = playtimeMinutes / 60;

    if (heures <= seuilHeures) return true;
    if (nbAchievements / heures >= seuilRatio) return true;

    return false;
}

/**
 * Explique pourquoi un jeu a été jeté automatiquement dans le Trou.
 * À n'appeler que si `isCacaGame` a renvoyé `true`.
 *
 * @param {Object} params
 * @param {number} [params.nbAchievements=0]
 * @param {number} params.playtimeMinutes
 * @param {number} params.seuilHeures
 * @param {number} params.seuilRatio
 * @returns {string}
 */
function describeCacaReason({
    nbAchievements = 0,
    playtimeMinutes = 0,
    seuilHeures,
    seuilRatio,
}) {
    const heures = playtimeMinutes / 60;

    if (heures <= seuilHeures) {
        const minutes = Math.round(playtimeMinutes);
        const duree =
            minutes < 60
                ? `${minutes} min`
                : `${heures.toFixed(1).replace(".", ",")} h`;
        return `Tu n'as joué que **${duree}** à ce jeu, sous le seuil de **${seuilHeures} h**. Le Trou récupère les jeux à peine lancés.`;
    }

    const ratio = Math.round(nbAchievements / heures);
    const duree = `${heures.toFixed(1).replace(".", ",")} h`;
    return `**${nbAchievements} succès en ${duree}**, soit **${ratio} succès/h** (seuil : **${seuilRatio}**). Le Trou récupère les jeux aux succès trop faciles.`;
}

module.exports = {
    getCacaThresholds,
    isCacaGame,
    describeCacaReason,
};
