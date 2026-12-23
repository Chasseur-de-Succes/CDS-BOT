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
            hp: 2000,
            slug: "camper_hunter",
            order: 0,
            // Joueur derrière le boss : s'il valide un jeu une fois le boss
            // révélé, il le soigne au lieu de l'attaquer.
            discordId: "353140568358125568",
        },
    ],
};
