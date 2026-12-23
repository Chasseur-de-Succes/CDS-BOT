/**
 * Définitions des boss de la Tour, par saison.
 *
 * Les boss sont insérés en base au démarrage de la saison (`start`) à partir
 * de ces données. L'image est résolue via `slug` dans
 * `data/img/event/tower/<slug>.<ext>` (carrée ou portrait) ; l'état « vaincu »
 * est produit à l'affichage (désaturation + tampon « BANNI »).
 *
 * Types de faiblesse implémentés : GENRE, TAG, PUBLISHER, DEVELOPER, DECADE,
 * LANGUAGE, TITLE, ACHIEVEMENT, RARE_ACHIEVEMENT, CATEGORY, METACRITIC,
 * SUCCESS_COUNT.
 *
 * Types de bouclier implémentés : INDIE_COUNT, PRE_2015_COUNT, GENRE_COUNT,
 * TAG_COUNT, PUBLISHER_COUNT, DEVELOPER_COUNT, LANGUAGE_COUNT, SUCCESS_COUNT,
 * METACRITIC_COUNT, RARE_ACHIEVEMENT_COUNT, TITLE_WORD_COUNT,
 * DESCRIPTION_WORD_COUNT, ACHIEVEMENT_WORD_COUNT, ACHIEVEMENT_HOUR_COUNT,
 * RELEASE_DAY_COUNT, COMPLETION_DAY_COUNT, CATEGORY_COUNT.
 * Les types du plan §8.7/§8.8 non listés ici restent à implémenter.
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
        },
        {
            name: "L'Alibi Familial",
            hp: 640,
            slug: "l_alibi_familial",
            order: 3,
            weakness: { type: "TAG", value: 3841 },
            shield: {
                type: "DESCRIPTION_WORD_COUNT",
                // Mots dans le titre/la description courte + tags Steam Cats/Dogs.
                value: {
                    words: [
                        "cat",
                        "cats",
                        "kitten",
                        "kitty",
                        "feline",
                        "dog",
                        "dogs",
                        "puppy",
                        "canine",
                        "chat",
                        "chien",
                        "chiot",
                        "felin",
                        "félin",
                        "canin",
                    ],
                    tagIds: [17894, 1637],
                },
                threshold: 6,
                breakPercent: 0.1,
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
        },
    ],
};
