/**
 * Corrige le bouclier de L'Alibi Familial pour les saisons 2 déjà lancées.
 *
 * Le shield `DESCRIPTION_WORD_COUNT` accepte désormais un JSON
 * `{ words, tagIds }` : les tags Steam Cats (17894) / Dogs (1637) sont pris en
 * compte en plus des mots du titre et de la description courte.
 *
 * Les nouvelles saisons sont créées avec la bonne valeur depuis
 * `data/event/tower/bosses.js` ; cette migration ne sert qu'aux saisons déjà
 * démarrées avant le correctif.
 *
 * @param { import("knex").Knex } knex
 * @returns { Promise<void> }
 */
const OLD_VALUE =
    "cat,cats,kitten,kitty,feline,dog,dogs,puppy,canine,chat,chien,chiot,felin,félin,canin";
const NEW_VALUE = JSON.stringify({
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
});

exports.up = async (knex) => {
    await knex("TowerBoss")
        .where({ season: 2, name: "L'Alibi Familial" })
        .update({ shieldValue: NEW_VALUE });
};

exports.down = async (knex) => {
    await knex("TowerBoss")
        .where({ season: 2, name: "L'Alibi Familial" })
        .update({ shieldValue: OLD_VALUE });
};
