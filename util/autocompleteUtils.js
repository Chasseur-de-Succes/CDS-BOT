// ---------------
// Helper functions for Discord slash command autocomplete
// ---------------
const { DISCORD_LIMITS } = require("../util/constants");
const { GameRepository } = require("../repositories");

/**
 * Tronquer le nom s'il dépasse la limite de caractères autorisée par Discord
 * pour les options d'autocomplétion (100 char)
 * @param {string} name Le nom à formater
 * @returns {string} Le nom tronqué si nécessaire, sinon le nom original
 */
function truncateAutocompleteName(name) {
    return name?.length > DISCORD_LIMITS.CHAR_LIMIT_AUTOCOMPLETE
        ? `${name.substring(0, DISCORD_LIMITS.CHAR_LIMIT_AUTOCOMPLETE - 4)}...`
        : name;
}

/**
 * Obtenir une liste de jeux correspondant à la saisie afin de les proposer lors de l'autocomplétion
 * @param {string} query Texte a recherché
 * @returns {Array<{name: string, value: string}>} Liste des jeux correspondant à la recherche
 */
async function getGameAutocompleteOptions(query) {
    let filtered = [];
    let choices = [];
    let exact = [];

    const type = ["game"];
    const limit = DISCORD_LIMITS.CHOICES_PER_AUTOCOMPLETE;

    // recherche nom exacte
    exact = await GameRepository.findByNameExactly(query, type);

    // recup limit de 25 jeux, correspondant a la value rentré
    filtered = await GameRepository.findByName(query, limit, type);

    // filtre nom jeu existant ET != du jeu exact trouvé (pour éviter doublon)
    filtered = filtered.filter(
        (jeu) => jeu.name && jeu.name !== exact[0]?.name,
    );

    // Formatage des objets pour l'autocomplete Discord ({ name, value })
    choices = filtered.map((element) => ({
        // si nom jeu dépasse limite imposé par Discord (100 char)
        name: truncateAutocompleteName(element.name),
        // on utilise l'appid pour le jeu
        value: String(element.appid),
    }));

    // si nom exact trouvé (pour 'jeu')
    if (exact.length === 1) {
        const jeuExact = exact[0];
        // on récupère les 24 premiers
        choices = choices.slice(0, 24);
        // et on ajoute en 1er l'exact
        choices.unshift({
            name: truncateAutocompleteName(jeuExact.name),
            value: String(jeuExact.appid),
        });
    }

    return choices;
}

/**
 * Formate un libellé d'autocomplete « Nom (appid) ».
 * On réserve la place du suffixe pour ne jamais tronquer l'appid, la limite
 * Discord étant de 100 caractères par choix.
 * @param {string} name Nom du jeu
 * @param {string|number} appid AppID Steam
 * @returns {string} Libellé prêt pour Discord
 */
function formatGameChoice(name, appid) {
    const suffix = ` (${appid})`;
    const maxNameLength =
        DISCORD_LIMITS.CHAR_LIMIT_AUTOCOMPLETE - suffix.length;
    const truncated = truncateAutocompleteName(name ?? "");
    const base =
        truncated.length > maxNameLength
            ? `${truncated.substring(0, maxNameLength - 3)}...`
            : truncated;
    return `${base}${suffix}`;
}

/**
 * Autocomplete des jeux via l'API Steam (store), avec repli sur la BDD.
 * Utilisé par `/tower valider-jeu` : un jeu peut être validé même s'il n'est
 * pas encore connu du bot.
 * @param {import("discord.js").Client} client Client Discord (expose getGamesByName)
 * @param {string} query Texte recherché
 * @returns {Promise<Array<{name: string, value: string}>>} Liste des jeux proposés
 */
async function getSteamGameAutocompleteOptions(client, query) {
    const term = String(query ?? "").trim();
    if (!term) return [];

    const limit = DISCORD_LIMITS.CHOICES_PER_AUTOCOMPLETE;

    // 1) Recherche Steam
    try {
        const items = await client.getGamesByName(term);

        // L'API store ne distingue pas les jeux des DLC/soundtracks : on
        // récupère les infos de base de chaque app en parallèle (type + nom)
        // et on ne garde que les `game`. Le nom est ainsi déjà en cache pour
        // la validation.
        const enrichedItems = await Promise.all(
            (items ?? []).map(async (item) => ({
                item,
                basic: await client.getAppBasic(item.id),
            })),
        );

        const seen = new Set();
        const choices = [];
        for (const { item, basic } of enrichedItems) {
            if (basic?.type !== "game") continue;
            const appid = String(item.id);
            if (seen.has(appid)) continue;
            seen.add(appid);
            choices.push({
                name: formatGameChoice(basic.name ?? item.name, appid),
                value: appid,
            });
            if (choices.length >= limit) break;
        }
        if (choices.length > 0) return choices;
    } catch (err) {
        logger.warn(
            `.. recherche Steam indisponible pour "${term}" : ${err.message ?? err}`,
        );
    }

    // 2) Repli BDD : jeux déjà connus du bot.
    try {
        const dbChoices = await getGameAutocompleteOptions(term);
        return dbChoices.slice(0, limit).map((choice) => ({
            name: formatGameChoice(choice.name, choice.value),
            value: choice.value,
        }));
    } catch (err) {
        logger.warn(
            `.. recherche BDD indisponible pour "${term}" : ${err.message ?? err}`,
        );
        return [];
    }
}

module.exports = {
    truncateAutocompleteName,
    getGameAutocompleteOptions,
    getSteamGameAutocompleteOptions,
};
