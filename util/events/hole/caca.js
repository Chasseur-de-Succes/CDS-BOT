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

module.exports = {
    getCacaThresholds,
    isCacaGame,
};
