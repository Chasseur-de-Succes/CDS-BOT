/**
 * Définitions des boss du Trou, par saison.
 *
 * Un seul boss : Camper-Hunter. L'image est résolue via `slug` dans
 * `data/img/event/hole/<slug>.<ext>` (carrée ou portrait) ; l'état « vaincu »
 * est produit à l'affichage (désaturation + tampon « BANNI »).
 */
module.exports = {
    2: [
        {
            name: "Camper-Hunter",
            hp: 500,
            slug: "camper_hunter",
            order: 0,
        },
    ],
};
