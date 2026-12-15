/**
 * Définitions des boss du Trou, par saison.
 *
 * Un seul boss : Camper Hunter. Les images sont résolues via `slug` dans
 * `data/img/event/hole/` (états `normal`, `dead` : pas de bouclier, donc pas
 * d'état verrouillé).
 */
module.exports = {
    2: [
        {
            name: "Camper Hunter",
            hp: 500,
            slug: "camper_hunter",
            order: 0,
            images: {
                normal: "camper_hunter.jpg",
                dead: "camper_hunter_dead.jpg",
            },
        },
    ],
};
