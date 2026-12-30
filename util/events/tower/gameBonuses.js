const moment = require("moment");
const { SEASONS } = require("../../../data/event/tower/constants.json");
const {
    TowerRepository,
    StalkerBonusRepository,
} = require("../../../repositories");
const { refreshEventFeed } = require("../common/eventFeed");

/**
 * Récupère les métadonnées Steam utiles aux bonus, faiblesses et boucliers.
 *
 * `withDetails` évite un appel supplémentaire à getAppDetails pour la saison 1,
 * qui n'a besoin que des genres et des tags.
 */
async function fetchGameMetadata(client, appid, { withDetails = false } = {}) {
    const [genres, tags] = await Promise.all([
        client.fetchAppGenres(appid),
        client.fetchTags(appid),
    ]);

    let appDetails = null;
    if (withDetails) {
        // Les métadonnées détaillées sont optionnelles : une erreur Steam ne
        // doit jamais bloquer la validation (pas de critique, pas de malus).
        try {
            const response = await client.getAppDetails(appid);
            appDetails = response?.body?.[appid]?.data ?? null;
        } catch (err) {
            logger.warn(
                `.. détails Steam indisponibles pour ${appid} : ${err.message ?? err}`,
            );
        }
    }

    return {
        genres: genres ?? [],
        tags: tags ?? [],
        appDetails,
        name: appDetails?.name ?? "",
        publishers: appDetails?.publishers ?? [],
        developers: appDetails?.developers ?? [],
        languages: (appDetails?.supported_languages ?? "")
            .split(",")
            .map((language) => language.trim())
            .filter(Boolean),
        releaseDate: appDetails?.release_date?.date ?? null,
        releaseYear: appDetails?.release_date?.date
            ? Number(appDetails.release_date.date.slice(-4))
            : null,
        metacritic: appDetails?.metacritic?.score ?? null,
        achievementsTotal: appDetails?.achievements?.total ?? 0,
        shortDescription: appDetails?.short_description ?? "",
        categories: appDetails?.categories ?? [],
    };
}

/**
 * Récupère les métadonnées de succès (globales + schéma).
 * À appeler uniquement si la faiblesse/bouclier du boss en a besoin.
 */
async function fetchAchievementMetadata(client, appid, steamId = null) {
    // Chaque appel est isolé : un endpoint en erreur ne doit pas empêcher de
    // calculer la faiblesse/le bouclier à partir des autres métadonnées.
    const safeCall = async (label, call, fallback) => {
        try {
            return await call();
        } catch (err) {
            logger.warn(
                `.. ${label} indisponible pour ${appid} : ${err.message ?? err}`,
            );
            return fallback;
        }
    };

    const [globalResponse, schema, playerAchievements] = await Promise.all([
        safeCall(
            "succès globaux Steam",
            () => client.getAchievements(appid),
            null,
        ),
        safeCall(
            "schéma des succès Steam",
            () => client.getSchemaForGame(appid),
            null,
        ),
        steamId
            ? safeCall(
                  "succès du joueur Steam",
                  () => client.getPlayerAchievements(steamId, appid),
                  [],
              )
            : [],
    ]);

    const globalAchievements =
        globalResponse?.body?.achievementpercentages?.achievements ?? [];
    const achievements = schema?.availableGameStats?.achievements ?? [];

    return {
        globalAchievements,
        playerAchievements: playerAchievements ?? [],
        achievementNames: achievements.map(
            (achievement) => achievement.displayName ?? achievement.name ?? "",
        ),
        hasRareAchievement: globalAchievements.some(
            (achievement) => Number(achievement.percent) < 1,
        ),
    };
}

/**
 * Calcule les correspondances entre les champs mensuels et les genres/tags
 * du jeu, dans l'ordre Steam (genres d'abord, puis tags).
 */
function computeMonthlyBonuses(monthlyFields = [], genres = [], tags = []) {
    // Les ids Steam arrivent en string côté genres (`"1"`) et en number côté
    // tags (`1685`), alors que `ClueField.value` est un integer en base.
    // On normalise tout en number pour que les deux types matchent.
    const genreOrder = new Map(
        genres.map((genre, index) => [Number(genre.id), index]),
    );
    const tagOrder = new Map(
        tags.map((tag, index) => [Number(tag.tagId), index]),
    );
    const rank = (field) =>
        (field.type === "genre"
            ? genreOrder.get(Number(field.value))
            : tagOrder.get(Number(field.value))) ?? 0;

    const matches = monthlyFields
        .filter((field) =>
            (field.type === "genre" ? genreOrder : tagOrder).has(
                Number(field.value),
            ),
        )
        .sort((a, b) =>
            a.type !== b.type
                ? a.type === "genre"
                    ? -1
                    : 1
                : rank(a) - rank(b),
        );

    const genresFoundArr = matches
        .filter((field) => field.type === "genre")
        .map((field) => field.name);
    const tagsFoundArr = matches
        .filter((field) => field.type === "tag")
        .map((field) => field.name);

    return {
        matches,
        genresFoundArr,
        tagsFoundArr,
        isMonthlyGenre: genresFoundArr.length > 0,
        isMonthlyTag: tagsFoundArr.length > 0,
        genresFound: genresFoundArr.join(", "),
        tagFound: tagsFoundArr.join(", "),
        foundIds: matches.map((field) => field.id),
    };
}

function computeHiddenBonus(appid, season) {
    const seasonConfig = SEASONS[String(season)] ?? {};
    const hiddenMap = seasonConfig.HIDDEN_GAME_APPID;
    const appidStr = String(appid);

    return {
        isHiddenApp: !!hiddenMap && Object.hasOwn(hiddenMap, appidStr),
        hiddenMap,
        appidStr,
        seasonConfig,
    };
}

function computeBacklogBonus(firstUnlock, season) {
    const seasonConfig = SEASONS[String(season)] ?? {};
    // `process.env.*` renvoie une string : on force le nombre pour que les
    // comparaisons et les incréments restent numériques.
    const nbYearsSmallBonus =
        Number(process.env.NB_YEARS_SMALL_BONUS) ||
        seasonConfig.NB_YEARS_SMALL_BONUS;
    const nbYearsBonus =
        Number(process.env.NB_YEARS_BONUS) || seasonConfig.NB_YEARS_BONUS;
    const nbDiffYears = firstUnlock
        ? Math.abs(moment(firstUnlock).diff(moment(), "years", true))
        : 0;

    return { nbDiffYears, nbYearsSmallBonus, nbYearsBonus };
}

/**
 * Calcule tous les bonus d'un jeu validé :
 * - jeu caché ;
 * - genre/tag du mois ;
 * - backlog.
 *
 * @returns {Promise<{
 *   step: number,
 *   dmgBonus: number,
 *   infoBonus: object,
 *   bonusLog: string,
 *   monthlyFields: object[],
 *   matches: object[],
 *   isHiddenApp: boolean,
 *   stalkerBonus: boolean,
 *   stalkerAlreadyClaimed: boolean,
 *   dmgMultiplier: number,
 *   isMonthlyGenre: boolean,
 *   isMonthlyTag: boolean,
 *   metadata: object,
 *   monthly: object,
 *   backlog: object,
 * }>}
 */
async function computeGameBonuses({
    client,
    appid,
    firstUnlock,
    season,
    tower,
    userDb,
    withDetails = false,
    claimStalkerBonus,
}) {
    const hidden = computeHiddenBonus(appid, season);
    const stalkerMultiplier =
        Number(hidden.seasonConfig.STALKER_BONUS_MULTIPLIER) || 0;
    const isStalkerGame = hidden.isHiddenApp && stalkerMultiplier > 1;

    // Un jeu Stalker ne donne son bonus qu'une seule fois par saison, tous
    // joueurs confondus. Le claim est atomique (contrainte UNIQUE en base) :
    // le premier à valider le jeu remporte le bonus.
    let stalkerBonus = false;
    if (isStalkerGame && userDb?.id) {
        const claim = claimStalkerBonus ?? StalkerBonusRepository.tryClaim;
        stalkerBonus = await claim({ season, appid, userId: userDb.id });
    }
    const stalkerAlreadyClaimed = isStalkerGame && !stalkerBonus;
    // Sans claim gagné, un jeu Stalker se comporte comme un jeu normal.
    const hiddenGrantsBonus =
        hidden.isHiddenApp && (!isStalkerGame || stalkerBonus);

    const metadata = await fetchGameMetadata(client, appid, { withDetails });
    const monthlyFields = await TowerRepository.findMonthlyFields(
        tower?.msgClueId,
    );
    const monthly = computeMonthlyBonuses(
        monthlyFields,
        metadata.genres,
        metadata.tags,
    );
    const backlog = computeBacklogBonus(firstUnlock, season);

    const infoBonus = {
        isHiddenApp: hidden.isHiddenApp,
        stalkerBonus,
        stalkerAlreadyClaimed,
        genresFound: monthly.genresFound,
        tagFound: monthly.tagFound,
    };

    let step = 1;
    let dmgBonus = 0;
    let bonusLog = "";

    if (
        hiddenGrantsBonus ||
        monthly.isMonthlyGenre ||
        monthly.isMonthlyTag ||
        backlog.nbDiffYears >= backlog.nbYearsSmallBonus
    ) {
        step++;

        if (hiddenGrantsBonus) {
            bonusLog = isStalkerGame
                ? `> -- jeu bonus Stalker de \`${hidden.hiddenMap[hidden.appidStr]}\` (x${stalkerMultiplier})\n`
                : `> -- jeu caché de \`${hidden.hiddenMap[hidden.appidStr]}\`\n`;
        }
        if (monthly.isMonthlyGenre) {
            bonusLog += `> -- genre du mois (${monthly.genresFound})\n`;
        }
        if (monthly.isMonthlyTag) {
            bonusLog += `> -- tag du mois (${monthly.tagFound})\n`;
        }

        const dateFirstUnlock = firstUnlock
            ? moment(firstUnlock).format("DD/MM/YYYY")
            : "date inconnue";
        if (backlog.nbDiffYears >= backlog.nbYearsBonus) {
            step++;
            bonusLog += `> -- 1er succès il y a DÉJÀ ${backlog.nbYearsBonus} ans !\n`;
            infoBonus.nbYearsBonus = backlog.nbYearsBonus;
            infoBonus.dateFirstUnlock = dateFirstUnlock;
        } else if (backlog.nbDiffYears >= backlog.nbYearsSmallBonus) {
            bonusLog += `> -- 1er succès il y a déjà ${backlog.nbYearsSmallBonus} ans !\n`;
            infoBonus.nbYearsBonus = backlog.nbYearsSmallBonus;
            infoBonus.dateFirstUnlock = dateFirstUnlock;
        }

        if (
            hiddenGrantsBonus ||
            monthly.isMonthlyGenre ||
            monthly.isMonthlyTag
        ) {
            dmgBonus = 1;
        }
    }

    // Bonus Stalker : double la montée (étages/profondeur) et les dégâts.
    // Le multiplicateur s'applique au total, autres bonus compris.
    const stepMultiplier = stalkerBonus ? stalkerMultiplier : 1;
    const dmgMultiplier = stalkerBonus ? stalkerMultiplier : 1;
    step *= stepMultiplier;

    return {
        step,
        dmgBonus,
        dmgMultiplier,
        infoBonus,
        bonusLog,
        monthlyFields,
        matches: monthly.matches,
        isHiddenApp: hidden.isHiddenApp,
        stalkerBonus,
        stalkerAlreadyClaimed,
        isMonthlyGenre: monthly.isMonthlyGenre,
        isMonthlyTag: monthly.isMonthlyTag,
        metadata,
        monthly,
        backlog,
    };
}

/**
 * Marque les champs de l'indice mensuel trouvés, puis rafraîchit le feed
 * (l'indice y est affiché dans son propre embed).
 *
 * @param {object} client
 * @param {string} guildId
 * @param {number} season
 * @param {object[]} matches champs trouvés par le jeu validé
 */
async function markMonthlyFieldsFound(client, guildId, season, matches) {
    const newlyFound = matches.filter((field) => !field.found);

    if (matches.length === 0 || newlyFound.length === 0) return;

    await Promise.all(
        newlyFound.map((field) =>
            TowerRepository.updateClueField(field.id, { found: true }),
        ),
    );
    newlyFound.forEach((field) => {
        field.found = true;
    });

    await refreshEventFeed(client, guildId, season);
}

module.exports = {
    fetchGameMetadata,
    fetchAchievementMetadata,
    computeMonthlyBonuses,
    computeGameBonuses,
    markMonthlyFieldsFound,
};
