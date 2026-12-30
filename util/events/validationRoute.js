/**
 * Décide du routage d'une validation de jeu entre la Tour et le Trou.
 *
 * Règles :
 * - aucun événement disponible → `ended` ;
 * - jeu caca + Trou vivant → `direct_hole` (sans bouton) ;
 * - jeu caca + Trou terminé → `refuse_caca` (jamais reporté sur la Tour) ;
 * - sinon → `buttons` avec les cibles disponibles.
 *
 * @param {Object} params
 * @param {boolean|null} params.caca Résultat de la détection caca.
 * @param {boolean} params.tourAvailable La Tour accepte-t-elle des validations ?
 * @param {boolean} params.holeAvailable Le Trou accepte-t-il des validations ?
 * @returns {{action: "ended"|"direct_hole"|"refuse_caca"|"buttons", targets: Array<"tower"|"hole">}}
 */
function resolveValidationRoute({ caca, tourAvailable, holeAvailable }) {
    if (!tourAvailable && !holeAvailable) {
        return { action: "ended", targets: [] };
    }

    if (caca === true) {
        if (holeAvailable) {
            return { action: "direct_hole", targets: ["hole"] };
        }
        return { action: "refuse_caca", targets: [] };
    }

    const targets = [];
    if (tourAvailable) targets.push("tower");
    if (holeAvailable) targets.push("hole");

    return { action: "buttons", targets };
}

module.exports = { resolveValidationRoute };
