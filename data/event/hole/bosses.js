/**
 * Définitions des boss du Trou, par saison.
 *
 * Un seul boss : Camper Hunter. Les images sont résolues via `slug` dans
 * `data/img/event/hole/`.
 */
module.exports = {
    2: [
        {
            name: "Camper Hunter",
            hp: 500,
            slug: "camper_hunter",
            order: 0,
            images: {
                alive: "camper_hunter.jpg",
                dead: "camper_hunter_dead.jpg",
            },
        },
    ],
};
