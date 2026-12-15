/**
 * Définitions des boss de la Tour, par saison.
 *
 * Les boss sont insérés en base au démarrage de la saison (`start`) à partir
 * de ces données. Les images sont résolues via `slug` dans
 * `data/img/event/tower/` (états `normal`, `locked`, `dead`).
 *
 * Types de faiblesse : GENRE, TAG, PUBLISHER, DEVELOPER, DECADE, LANGUAGE,
 * TITLE, ACHIEVEMENT, PLAYTIME, RELEASE_DATE, RARE_ACHIEVEMENT, CATEGORY,
 * PRICE, METACRITIC, RECOMMENDATIONS, PLATFORM, SUCCESS_COUNT, DELISTED,
 * BACKLOG.
 *
 * Types de bouclier : voir le plan §8.8.
 */
module.exports = {
    2: [
        {
            name: "Le Complice",
            hp: 80,
            slug: "le_complice",
            order: 0,
            weakness: { type: "TAG", value: 1685 },
            shield: {
                type: "PUBLISHER_COUNT",
                // null = le premier éditeur validé est mémorisé dans shieldValue
                value: null,
                threshold: 3,
                breakPercent: 0.1,
            },
            images: {
                normal: "le_complice.jpg",
                locked: "le_complice_locked.jpg",
                dead: "le_complice_dead.jpg",
            },
        },
        {
            name: "Le Déconnecté",
            hp: 160,
            slug: "le_deconnecte",
            order: 1,
            weakness: {
                type: "TITLE",
                value: "ghost|mystery|disconnect|phantom|spectre|fantome|fantôme|deconnecte|déconnecté",
            },
            shield: {
                type: "ACHIEVEMENT_HOUR_COUNT",
                value: "23-5",
                threshold: 4,
                breakPercent: 0.1,
            },
            images: {
                normal: "le_deconnecte.jpg",
                locked: "le_deconnecte_locked.jpg",
                dead: "le_deconnecte_dead.jpg",
            },
        },
        {
            name: "Le Faux Prodige",
            hp: 320,
            slug: "le_faux_prodige",
            order: 2,
            weakness: { type: "RARE_ACHIEVEMENT", value: null },
            shield: {
                type: "METACRITIC_COUNT",
                value: 85,
                threshold: 5,
                breakPercent: 0.1,
            },
            images: {
                normal: "le_faux_prodige.jpg",
                locked: "le_faux_prodige_locked.jpg",
                dead: "le_faux_prodige_dead.jpg",
            },
        },
        {
            name: "L'Alibi Familial",
            hp: 640,
            slug: "l_alibi_familial",
            order: 3,
            weakness: { type: "TAG", value: 3841 },
            shield: {
                type: "DESCRIPTION_WORD_COUNT",
                value: "cat,cats,kitten,kitty,feline,dog,dogs,puppy,canine,chat,chien,chiot,felin,félin,canin",
                threshold: 6,
                breakPercent: 0.1,
            },
            images: {
                normal: "l_alibi_familial.jpg",
                locked: "l_alibi_familial_locked.jpg",
                dead: "l_alibi_familial_dead.jpg",
            },
        },
        {
            name: "SAM-blant de Gamer",
            hp: 1280,
            slug: "sam_blant",
            order: 4,
            weakness: { type: "SUCCESS_COUNT", value: 100 },
            shield: {
                type: "ACHIEVEMENT_WORD_COUNT",
                value: "cheat,hack,sam",
                threshold: 3,
                breakPercent: 0.1,
            },
            images: {
                normal: "sam_blant.jpg",
                locked: "sam_blant_locked.jpg",
                dead: "sam_blant_dead.jpg",
            },
        },
    ],
};
